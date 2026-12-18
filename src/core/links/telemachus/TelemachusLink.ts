import { TelemachusClient, endpoints } from "../../api/TelemachusClient";
import type { ServerPush, TelemetryValue } from "../../api/protocol";
import { TELEMACHUS } from "../ids";
import { TelemachusBodies } from "./TelemachusBodies";
import { TelemachusTargets } from "./TelemachusTargets";
import type { CommandResult, LinkDiagnostics, LinkState, OrbitDirectory, RoutableLink, TargetDirectory, TelemetryValues } from "../types";

/**
 * Adapts the Telemachus WebSocket client to the RoutableLink contract. Telemachus always reports on, and
 * commands, KSP's active craft. The wire protocol itself stays in TelemachusClient (single responsibility).
 */
export class TelemachusLink implements RoutableLink {
  readonly id = TELEMACHUS;
  readonly name = "TELEMACHUS";
  readonly lastError = null;
  readonly targets: TargetDirectory = new TelemachusTargets(this);
  readonly orbits: OrbitDirectory = new TelemachusBodies(this);
  private readonly client: TelemachusClient;
  private readonly valueListeners = new Set<(v: TelemetryValues) => void>();
  private readonly diagListeners = new Set<(d: LinkDiagnostics) => void>();

  constructor(hostPort: string, client?: TelemachusClient) {
    this.client = client ?? new TelemachusClient({ url: endpoints(hostPort).ws });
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
  onDiagnostics(listener: (d: LinkDiagnostics) => void): () => void {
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
