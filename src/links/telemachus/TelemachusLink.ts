import { TelemachusClient, endpoints } from "../../api/TelemachusClient";
import type { ServerPush, TelemetryValue } from "../../api/protocol";
import type { CommandResult, GameLink, LinkState, TelemetryValues } from "../types";

export interface TelemachusDiagnostics {
  unknown: string[];
  errors: Record<string, string>;
}

/**
 * Adapts the Telemachus WebSocket client to the GameLink contract. Telemachus always reports on, and
 * commands, KSP's active craft. The wire protocol itself stays in TelemachusClient (single responsibility).
 */
export class TelemachusLink implements GameLink {
  readonly name = "TELEMACHUS";
  private readonly client: TelemachusClient;
  private readonly valueListeners = new Set<(v: TelemetryValues) => void>();
  private readonly diagListeners = new Set<(d: TelemachusDiagnostics) => void>();

  constructor(hostPort: string, rate: number, client?: TelemachusClient) {
    this.client = client ?? new TelemachusClient({ url: endpoints(hostPort).ws, rate });
    this.client.onPush((p) => this.onPush(p));
  }

  get url(): string {
    return this.client.url;
  }

  connect(): void {
    this.client.connect();
  }
  disconnect(): void {
    this.client.disconnect();
  }
  getState(): LinkState {
    return this.client.getState();
  }
  onState(listener: (s: LinkState) => void): () => void {
    return this.client.onState(listener);
  }
  setRate(ms: number): void {
    this.client.setRate(ms);
  }

  subscribe(keys: readonly string[]): () => void {
    return this.client.subscribe(keys);
  }
  subscribedKeys(): string[] {
    return this.client.subscribedKeys();
  }
  onValues(listener: (v: TelemetryValues) => void): () => void {
    this.valueListeners.add(listener);
    return () => this.valueListeners.delete(listener);
  }
  /** Telemachus-specific: keys it doesn't know and per-key errors, for the INCO console. */
  onDiagnostics(listener: (d: TelemachusDiagnostics) => void): () => void {
    this.diagListeners.add(listener);
    return () => this.diagListeners.delete(listener);
  }

  run(command: string): Promise<CommandResult> {
    return this.client.run(command);
  }

  private onPush(p: ServerPush) {
    const { unknown, errors, ...rest } = p;
    const values = rest as Record<string, TelemetryValue>;
    for (const l of this.valueListeners) l(values);
    for (const l of this.diagListeners) l({ unknown: unknown ?? [], errors: errors ?? {} });
  }
}
