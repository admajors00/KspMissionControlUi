import type { TelemetryValue } from "../../api/protocol";
import type { TelemetryValues } from "../types";
import type { CraftHandles, GlobalHandles } from "./handles";
import type { KrpcSession, StreamHandle } from "../../../../shared/krpc/session";
import type { DerivedEntry, StreamEntry, TelemetryRegistry } from "./telemetryMap";

export interface TelemetryContext {
  session(): KrpcSession | null;
  craft(): CraftHandles | null;
  /** Whether the craft being followed is KSP's active one (some kRPC calls only work for that craft). */
  followsActive(): boolean;
}

/**
 * Turns key subscriptions into kRPC streams, using the registry for the mapping. Reference-counts keys,
 * computes derived keys, batches value updates, and reopens craft streams when the followed craft changes.
 */
export class KrpcTelemetry {
  private readonly refs = new Map<string, number>();
  private readonly streams = new Map<string, StreamHandle>();
  private readonly opening = new Set<string>();
  private readonly values = new Map<string, TelemetryValue>();
  private readonly dependents = new Map<string, Set<string>>(); // dep key → derived keys
  private readonly listeners = new Set<(v: TelemetryValues) => void>();
  private batch: TelemetryValues = {};
  private flushQueued = false;
  private hz = 4;
  /** Bumped when a session ends (every stream) and when the craft changes (craft streams only). */
  private sessionGen = 0;
  private craftGen = 0;

  constructor(
    private readonly registry: TelemetryRegistry,
    private readonly ctx: TelemetryContext,
  ) {}

  provides(key: string): boolean {
    return this.registry.resolve(key) !== undefined;
  }

  subscribe(keys: readonly string[]): () => void {
    for (const k of keys) this.addRef(k);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      for (const k of keys) this.release(k);
    };
  }
  subscribedKeys(): string[] {
    return [...this.refs.keys()].filter((k) => !k.startsWith("krpc."));
  }
  onValues(l: (v: TelemetryValues) => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  setRate(ms: number) {
    this.hz = Math.max(0.2, 1000 / Math.max(50, ms));
    for (const s of this.streams.values()) void s.setRate(this.hz).catch(() => {});
  }

  /** The session changed: every stream is gone. Reopen what is subscribed. */
  resetAll() {
    this.sessionGen++;
    this.craftGen++;
    this.streams.clear();
    this.opening.clear();
    this.clearValues(() => true);
    for (const k of this.refs.keys()) void this.open(k);
  }

  /** The followed craft changed: close craft streams, blank their values, reopen on the new craft. */
  resetCraft() {
    this.craftGen++;
    for (const [k, s] of [...this.streams]) {
      if (this.scopeOf(k) === "craft") {
        void s.remove().catch(() => {});
        this.streams.delete(k);
      }
    }
    for (const k of [...this.opening]) if (this.scopeOf(k) === "craft") this.opening.delete(k);
    this.clearValues((k) => this.scopeOf(k) === "craft");
    for (const k of this.refs.keys()) if (this.scopeOf(k) === "craft") void this.open(k);
  }

  // ---------- internals ----------

  private scopeOf(key: string) {
    return this.registry.resolve(key)?.scope;
  }

  private addRef(key: string) {
    const n = this.refs.get(key) ?? 0;
    this.refs.set(key, n + 1);
    if (n > 0) return;
    const e = this.registry.resolve(key);
    if (e?.kind === "derived") {
      for (const d of e.deps) {
        if (!this.dependents.has(d)) this.dependents.set(d, new Set());
        this.dependents.get(d)!.add(key);
        this.addRef(d);
      }
      this.recompute(key, e);
    } else if (e) void this.open(key);
  }

  private release(key: string) {
    const n = this.refs.get(key) ?? 0;
    if (n > 1) {
      this.refs.set(key, n - 1);
      return;
    }
    this.refs.delete(key);
    const e = this.registry.resolve(key);
    if (e?.kind === "derived") {
      for (const d of e.deps) {
        this.dependents.get(d)?.delete(key);
        this.release(d);
      }
    }
    const s = this.streams.get(key);
    this.streams.delete(key);
    this.values.delete(key);
    void s?.remove().catch(() => {});
  }

  private async open(key: string) {
    const e = this.registry.resolve(key);
    const session = this.ctx.session();
    if (!e || e.kind !== "stream" || !session || this.streams.has(key) || this.opening.has(key)) return;
    const craft = this.ctx.craft();
    if (e.scope === "craft" && !craft) return;
    if (e.activeOnly && !this.ctx.followsActive()) return; // kRPC refuses it for other craft
    const generation = () => (e.scope === "craft" ? `${this.sessionGen}.${this.craftGen}` : `${this.sessionGen}`);
    const gen = generation();
    this.opening.add(key);
    const global: GlobalHandles = { spaceCenter: session.spaceCenter, krpc: session.krpc };
    try {
      const handle = await session.stream(
        () => (e as StreamEntry).call(craft as CraftHandles, global),
        (raw) => {
          if (gen !== generation()) return;
          void this.accept(key, e, raw);
        },
        () => {
          if (this.streams.get(key) === handle) this.streams.delete(key);
        },
        this.hz,
      );
      if (gen !== generation() || !this.refs.has(key)) {
        void handle.remove().catch(() => {});
        return;
      }
      this.streams.set(key, handle);
    } catch {
      // The call failed (unsupported on this craft, or connection dropped). Leave the key blank.
    } finally {
      this.opening.delete(key);
    }
  }

  private async accept(key: string, e: StreamEntry, raw: unknown) {
    let v: TelemetryValue | undefined;
    try {
      v = e.convert ? await e.convert(raw) : (raw as TelemetryValue);
    } catch {
      v = undefined;
    }
    this.set(key, v === undefined ? null : v);
  }

  private set(key: string, v: TelemetryValue) {
    const prev = this.values.get(key);
    if (prev === v && typeof v !== "object") return;
    this.values.set(key, v);
    if (!key.startsWith("krpc.")) this.batch[key] = v;
    for (const d of this.dependents.get(key) ?? []) {
      const e = this.registry.resolve(d);
      if (e?.kind === "derived") this.recompute(d, e);
    }
    this.queueFlush();
  }

  private recompute(key: string, e: DerivedEntry) {
    const v = e.compute(e.deps.map((d) => this.values.get(d)));
    if (v !== undefined) this.set(key, v);
  }

  private clearValues(pred: (k: string) => boolean) {
    for (const k of [...this.values.keys()]) {
      if (!pred(k)) continue;
      this.values.delete(k);
      if (!k.startsWith("krpc.")) this.batch[k] = null;
    }
    this.queueFlush();
  }

  private queueFlush() {
    if (this.flushQueued) return;
    this.flushQueued = true;
    setTimeout(() => {
      this.flushQueued = false;
      const b = this.batch;
      this.batch = {};
      if (Object.keys(b).length) for (const l of this.listeners) l(b);
    }, 20);
  }
}
