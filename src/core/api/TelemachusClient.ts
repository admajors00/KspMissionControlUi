import { gatewayUrl, usesGateway } from "../links/gateway";
import { ClientMessage, ServerPush, TelemetryValue, parsePush } from "./protocol";

export type LinkState = "idle" | "connecting" | "open" | "reconnecting" | "closed";

export interface CommandResult {
  command: string;
  /** Value the server returned for the command, if it echoed one. */
  value: TelemetryValue | undefined;
  /** Error text if the server reported one, or "TIMEOUT"/"LINK DOWN". */
  error?: string;
}

/** Minimal WebSocket surface, so tests can inject a fake. */
export interface SocketLike {
  readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  send(data: string): void;
  close(): void;
}

export type SocketFactory = (url: string) => SocketLike;

export interface ClientOptions {
  url: string;
  rate?: number;
  commandTimeoutMs?: number;
  socketFactory?: SocketFactory;
  /** Reconnect backoff in ms: starts at min, doubles to max. */
  backoff?: { min: number; max: number };
  schedule?: (fn: () => void, ms: number) => unknown;
  cancel?: (handle: unknown) => void;
}

interface Pending {
  command: string;
  resolve: (r: CommandResult) => void;
  timer: unknown;
}

const OPEN = 1;

/**
 * WebSocket client for Telemachus `/datalink`.
 * - Ref-counted subscriptions, batched into one `+`/`-` message per tick.
 * - `run()` sends a one-shot action and resolves with the value from the next push that carries it.
 * - Reconnects with exponential backoff and re-sends subscriptions and rate on open.
 */
export class TelemachusClient {
  readonly url: string;
  private rate: number;
  private readonly timeoutMs: number;
  private readonly factory: SocketFactory;
  private readonly backoff: { min: number; max: number };
  private readonly schedule: (fn: () => void, ms: number) => unknown;
  private readonly cancel: (h: unknown) => void;

  private ws: SocketLike | null = null;
  private state: LinkState = "idle";
  private wantOpen = false;
  private retryDelay: number;
  private retryHandle: unknown = null;

  private refs = new Map<string, number>();
  private pendingAdd = new Set<string>();
  private pendingRemove = new Set<string>();
  private flushQueued = false;

  private pending: Pending[] = [];
  private pushListeners = new Set<(p: ServerPush) => void>();
  private stateListeners = new Set<(s: LinkState) => void>();
  private sentListeners = new Set<(m: ClientMessage) => void>();

  lastPushAt = 0;

  constructor(opts: ClientOptions) {
    this.url = opts.url;
    this.rate = opts.rate ?? 250;
    this.timeoutMs = opts.commandTimeoutMs ?? 4000;
    this.factory = opts.socketFactory ?? ((u) => new WebSocket(u) as unknown as SocketLike);
    this.backoff = opts.backoff ?? { min: 500, max: 8000 };
    this.retryDelay = this.backoff.min;
    this.schedule = opts.schedule ?? ((fn, ms) => setTimeout(fn, ms));
    this.cancel = opts.cancel ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  }

  // ---------- lifecycle ----------

  connect(): void {
    this.wantOpen = true;
    if (this.ws) return;
    this.setState(this.state === "idle" || this.state === "closed" ? "connecting" : "reconnecting");
    let ws: SocketLike;
    try {
      ws = this.factory(this.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.retryDelay = this.backoff.min;
      this.setState("open");
      const keys = [...this.refs.keys()];
      this.pendingAdd.clear();
      this.pendingRemove.clear();
      const hello: ClientMessage = { rate: this.rate };
      if (keys.length) hello["+"] = keys;
      this.sendRaw(hello);
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== "string") return; // binary float frames unused
      let push: ServerPush;
      try {
        push = parsePush(ev.data);
      } catch {
        return;
      }
      this.lastPushAt = Date.now();
      this.resolvePending(push);
      for (const l of this.pushListeners) l(push);
    };
    ws.onerror = () => {
      /* close follows */
    };
    ws.onclose = () => {
      this.ws = null;
      this.failPending("LINK DOWN");
      if (this.wantOpen) this.scheduleReconnect();
      else this.setState("closed");
    };
  }

  disconnect(): void {
    this.wantOpen = false;
    if (this.retryHandle) this.cancel(this.retryHandle);
    this.retryHandle = null;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onclose = null;
      ws.close();
    }
    this.failPending("LINK DOWN");
    this.setState("closed");
  }

  private scheduleReconnect() {
    this.setState("reconnecting");
    const delay = this.retryDelay;
    this.retryDelay = Math.min(this.retryDelay * 2, this.backoff.max);
    this.retryHandle = this.schedule(() => {
      this.retryHandle = null;
      if (this.wantOpen) this.connect();
    }, delay);
  }

  getState(): LinkState {
    return this.state;
  }

  private setState(s: LinkState) {
    if (s === this.state) return;
    this.state = s;
    for (const l of this.stateListeners) l(s);
  }

  // ---------- subscriptions ----------

  subscribe(keys: readonly string[]): () => void {
    for (const k of keys) {
      const n = this.refs.get(k) ?? 0;
      this.refs.set(k, n + 1);
      if (n === 0) {
        if (this.pendingRemove.has(k)) this.pendingRemove.delete(k);
        else this.pendingAdd.add(k);
      }
    }
    this.queueFlush();
    let done = false;
    return () => {
      if (done) return;
      done = true;
      for (const k of keys) {
        const n = this.refs.get(k) ?? 0;
        if (n <= 1) {
          this.refs.delete(k);
          if (this.pendingAdd.has(k)) this.pendingAdd.delete(k);
          else this.pendingRemove.add(k);
        } else this.refs.set(k, n - 1);
      }
      this.queueFlush();
    };
  }

  subscribedKeys(): string[] {
    return [...this.refs.keys()];
  }

  setRate(ms: number) {
    this.rate = Math.max(50, Math.round(ms));
    if (this.isOpen()) this.sendRaw({ rate: this.rate });
  }

  getRate() {
    return this.rate;
  }

  /** Flush pending subscription changes now (normally done on a microtask). */
  flush() {
    this.flushQueued = false;
    if (!this.isOpen()) return; // resent in full on open
    const msg: ClientMessage = {};
    if (this.pendingAdd.size) msg["+"] = [...this.pendingAdd];
    if (this.pendingRemove.size) msg["-"] = [...this.pendingRemove];
    this.pendingAdd.clear();
    this.pendingRemove.clear();
    if (msg["+"] || msg["-"]) this.sendRaw(msg);
  }

  private queueFlush() {
    if (this.flushQueued) return;
    this.flushQueued = true;
    queueMicrotask(() => this.flush());
  }

  // ---------- commands ----------

  /** Send a one-shot action (e.g. `f.stage`, `f.setThrottle[0.5]`). */
  run(command: string): Promise<CommandResult> {
    return new Promise((resolve) => {
      if (!this.isOpen()) {
        resolve({ command, value: undefined, error: "LINK DOWN" });
        return;
      }
      const p: Pending = {
        command,
        resolve,
        timer: this.schedule(() => {
          this.pending = this.pending.filter((x) => x !== p);
          resolve({ command, value: undefined, error: "TIMEOUT" });
        }, this.timeoutMs),
      };
      this.pending.push(p);
      this.sendRaw({ run: [command] });
    });
  }

  private resolvePending(push: ServerPush) {
    if (!this.pending.length) return;
    const unknown = new Set(push.unknown ?? []);
    const errors = push.errors ?? {};
    const keep: Pending[] = [];
    const seen = new Set<string>();
    for (const p of this.pending) {
      // FIFO: one push answers at most one pending entry per command string.
      if (seen.has(p.command)) {
        keep.push(p);
        continue;
      }
      if (p.command in push || unknown.has(p.command) || p.command in errors) {
        seen.add(p.command);
        this.cancel(p.timer);
        p.resolve({
          command: p.command,
          value: push[p.command] as TelemetryValue | undefined,
          error: unknown.has(p.command) ? "UNKNOWN COMMAND" : errors[p.command],
        });
      } else keep.push(p);
    }
    this.pending = keep;
  }

  private failPending(reason: string) {
    for (const p of this.pending) {
      this.cancel(p.timer);
      p.resolve({ command: p.command, value: undefined, error: reason });
    }
    this.pending = [];
  }

  // ---------- events ----------

  onPush(l: (p: ServerPush) => void): () => void {
    this.pushListeners.add(l);
    return () => this.pushListeners.delete(l);
  }

  onState(l: (s: LinkState) => void): () => void {
    this.stateListeners.add(l);
    return () => this.stateListeners.delete(l);
  }

  /** Observe every message sent (used by the CAPCOM uplink log and tests). */
  onSent(l: (m: ClientMessage) => void): () => void {
    this.sentListeners.add(l);
    return () => this.sentListeners.delete(l);
  }

  private isOpen() {
    return !!this.ws && this.ws.readyState === OPEN && this.state === "open";
  }

  private sendRaw(msg: ClientMessage) {
    if (!this.ws) return;
    this.ws.send(JSON.stringify(msg));
    for (const l of this.sentListeners) l(msg);
  }
}

/** Build URLs from a "host:port" string. The host that served an HTTPS page is reached through its game gateway. */
export function endpoints(hostPort: string) {
  const hp = hostPort.trim().replace(/^\w+:\/\//, "").replace(/\/.*$/, "") || "localhost:8085";
  if (usesGateway(hp)) return { ws: `${gatewayUrl("telemachus", "wss")}/datalink`, http: gatewayUrl("telemachus", "https") };
  const secure = typeof location !== "undefined" && location.protocol === "https:";
  return {
    ws: `${secure ? "wss" : "ws"}://${hp}/datalink`,
    http: `${secure ? "https" : "http"}://${hp}`,
  };
}
