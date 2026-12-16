import type { LinkState } from "../types";
import type { KrpcSession } from "../../../../shared/krpc/session";

export interface ConnectionOptions {
  backoff?: { min: number; max: number };
  schedule?: (fn: () => void, ms: number) => unknown;
  cancel?: (handle: unknown) => void;
}

/**
 * Owns the kRPC session lifecycle only: open, notice a drop, retry with exponential backoff. What to do with
 * a session is the listeners' business (single responsibility).
 */
export class KrpcConnection {
  private state: LinkState = "idle";
  private session: KrpcSession | null = null;
  private wantOpen = false;
  private retryDelay: number;
  private retryHandle: unknown = null;
  private attempt = 0;
  private readonly stateListeners = new Set<(s: LinkState) => void>();
  private readonly sessionListeners = new Set<(s: KrpcSession | null) => void>();
  private readonly backoff: { min: number; max: number };
  private readonly schedule: (fn: () => void, ms: number) => unknown;
  private readonly cancel: (h: unknown) => void;
  lastError: string | null = null;

  constructor(
    private readonly open: () => Promise<KrpcSession>,
    opts: ConnectionOptions = {},
  ) {
    this.backoff = opts.backoff ?? { min: 1000, max: 15000 };
    this.retryDelay = this.backoff.min;
    this.schedule = opts.schedule ?? ((fn, ms) => setTimeout(fn, ms));
    this.cancel = opts.cancel ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  }

  getState(): LinkState {
    return this.state;
  }
  getSession(): KrpcSession | null {
    return this.session;
  }
  onState(l: (s: LinkState) => void): () => void {
    this.stateListeners.add(l);
    return () => this.stateListeners.delete(l);
  }
  onSession(l: (s: KrpcSession | null) => void): () => void {
    this.sessionListeners.add(l);
    return () => this.sessionListeners.delete(l);
  }

  connect(): void {
    this.wantOpen = true;
    if (this.state === "connecting" || this.state === "open") return;
    void this.tryOpen(this.state === "reconnecting" ? "reconnecting" : "connecting");
  }

  disconnect(): void {
    this.wantOpen = false;
    this.attempt++;
    if (this.retryHandle !== null) this.cancel(this.retryHandle);
    this.retryHandle = null;
    const s = this.session;
    this.setSession(null);
    void s?.close().catch(() => {});
    this.setState("closed");
  }

  private async tryOpen(state: LinkState) {
    const attempt = ++this.attempt;
    this.setState(state);
    try {
      const s = await this.open();
      if (attempt !== this.attempt || !this.wantOpen) {
        void s.close().catch(() => {});
        return;
      }
      this.retryDelay = this.backoff.min;
      this.lastError = null;
      this.setSession(s);
      this.setState("open");
      void s.closed.then((e) => {
        if (this.session !== s) return;
        this.lastError = e.message;
        this.setSession(null);
        this.retry();
      });
    } catch (e) {
      if (attempt !== this.attempt) return;
      this.lastError = (e as Error).message;
      this.retry();
    }
  }

  private retry() {
    if (!this.wantOpen) {
      this.setState("closed");
      return;
    }
    this.setState("reconnecting");
    const delay = this.retryDelay;
    this.retryDelay = Math.min(this.retryDelay * 2, this.backoff.max);
    this.retryHandle = this.schedule(() => {
      this.retryHandle = null;
      if (this.wantOpen) void this.tryOpen("reconnecting");
    }, delay);
  }

  private setSession(s: KrpcSession | null) {
    if (this.session === s) return;
    this.session = s;
    for (const l of this.sessionListeners) l(s);
  }
  private setState(s: LinkState) {
    if (this.state === s) return;
    this.state = s;
    for (const l of this.stateListeners) l(s);
  }
}
