import type { KrpcLink } from "./krpc/KrpcLink";
import { routeCommand, routeKey, type Route, type RouteContext } from "./routing";
import type { CommandResult, CommandSink, GameLink, TelemetrySource, TelemetryValues } from "./types";

type KrpcLike = Pick<
  KrpcLink,
  "subscribe" | "onValues" | "run" | "getState" | "onState" | "onCraftChange" | "followsActive" | "providesKey" | "providesCommand" | "isActiveOnlyCommand"
>;

/**
 * One TelemetrySource and CommandSink for the app, composed from the Telemachus and kRPC links. It applies
 * the routing policy (routing.ts) and re-applies it whenever kRPC connects, drops, or this browser starts
 * following a different craft. Consumers can't tell how many links there are (Liskov: it behaves like any
 * other TelemetrySource/CommandSink).
 */
export class LinkRouter implements TelemetrySource, CommandSink {
  private readonly refs = new Map<string, number>();
  private readonly routes = new Map<string, Route>();
  private readonly releases = new Map<string, () => void>();
  private readonly listeners = new Set<(v: TelemetryValues) => void>();
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly telemachus: GameLink | null,
    private readonly krpc: KrpcLike | null,
  ) {
    if (telemachus) this.offs.push(telemachus.onValues((v) => this.forward("telemachus", v)));
    if (krpc) {
      this.offs.push(
        krpc.onValues((v) => this.forward("krpc", v)),
        krpc.onState(() => this.reroute()),
        krpc.onCraftChange(() => this.reroute()),
      );
    }
  }

  dispose() {
    for (const o of this.offs) o();
    for (const r of this.releases.values()) r();
    this.releases.clear();
  }

  // ---------- TelemetrySource ----------
  subscribe(keys: readonly string[]): () => void {
    for (const k of keys) {
      const n = this.refs.get(k) ?? 0;
      this.refs.set(k, n + 1);
      if (n === 0) this.assign(k, this.routeFor(k));
    }
    let done = false;
    return () => {
      if (done) return;
      done = true;
      for (const k of keys) {
        const n = this.refs.get(k) ?? 0;
        if (n > 1) {
          this.refs.set(k, n - 1);
          continue;
        }
        this.refs.delete(k);
        this.releases.get(k)?.();
        this.releases.delete(k);
        this.routes.delete(k);
      }
    };
  }
  onValues(l: (v: TelemetryValues) => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  subscribedKeys(): string[] {
    return [...this.refs.keys()];
  }
  /** Which link currently answers a key (for the INCO console). */
  routeOf(key: string): Route | undefined {
    return this.routes.get(key);
  }

  // ---------- CommandSink ----------
  async run(command: string): Promise<CommandResult> {
    const r = routeCommand(command, { ...this.context(), krpcActiveOnly: (c) => this.krpc?.isActiveOnlyCommand(c) ?? false });
    if (r.to === "reject") return { command, value: undefined, error: r.reason };
    const link = r.to === "krpc" ? this.krpc : this.telemachus;
    if (!link) return { command, value: undefined, error: "NO LINK" };
    return link.run(command);
  }

  // ---------- internals ----------
  private context(): RouteContext {
    const open = this.krpc?.getState() === "open";
    return {
      krpcOpen: open,
      krpcProvides: (k) => this.krpc?.providesKey(k) === true || this.krpc?.providesCommand(k) === true,
      followsActive: !open || this.krpc!.followsActive(),
    };
  }
  private routeFor(key: string): Route {
    const ctx = this.context();
    return routeKey(key, { ...ctx, krpcProvides: (k) => this.krpc?.providesKey(k) === true });
  }

  private assign(key: string, route: Route) {
    if (this.routes.get(key) === route && this.releases.has(key)) return;
    this.releases.get(key)?.();
    this.releases.delete(key);
    this.routes.set(key, route);
    const link = route === "krpc" ? this.krpc : route === "telemachus" ? this.telemachus : null;
    if (link) this.releases.set(key, link.subscribe([key]));
    else for (const l of this.listeners) l({ [key]: null }); // nobody can answer: blank, never the wrong craft
  }

  private reroute() {
    for (const k of this.refs.keys()) {
      const r = this.routeFor(k);
      if (r !== this.routes.get(k)) this.assign(k, r);
    }
  }

  private forward(from: Route, v: TelemetryValues) {
    const out: TelemetryValues = {};
    let any = false;
    for (const k of Object.keys(v)) {
      if (this.routes.get(k) !== from) continue;
      out[k] = v[k];
      any = true;
    }
    if (any) for (const l of this.listeners) l(out);
  }
}
