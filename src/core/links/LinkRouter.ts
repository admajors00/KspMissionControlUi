import { NO_ROUTE, type Route, type RouteCandidate, routeCommand, routeKey } from "./routing";
import type { CommandResult, CommandSink, RoutableLink, TelemetrySource, TelemetryValues } from "./types";

/**
 * One TelemetrySource and CommandSink for the app, composed from any number of game links in order of preference.
 * It applies the routing policy (routing.ts) and re-applies it whenever a link connects, drops, or this browser
 * starts following a different craft. Consumers can't tell how many links there are (Liskov: it behaves like any
 * other TelemetrySource/CommandSink).
 */
export class LinkRouter implements TelemetrySource, CommandSink {
  private readonly refs = new Map<string, number>();
  private readonly routes = new Map<string, Route>();
  private readonly releases = new Map<string, () => void>();
  private readonly listeners = new Set<(v: TelemetryValues) => void>();
  private readonly offs: (() => void)[] = [];

  constructor(private readonly links: readonly RoutableLink[]) {
    for (const link of links) {
      this.offs.push(link.onValues((v) => this.forward(link.id, v)));
      // a link that answers anything does so connected or not: its state changes no route
      if (link.capabilities) this.offs.push(link.onState(() => this.reroute()));
      if (link.craft) this.offs.push(link.craft.onCraftChange(() => this.reroute()));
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
    const r = routeCommand(command, this.candidates("providesCommand"), this.followsActive());
    if ("reject" in r) return { command, value: undefined, error: r.reject };
    return this.link(r.to)!.run(command);
  }

  // ---------- internals ----------
  private link(id: Route): RoutableLink | undefined {
    return this.links.find((l) => l.id === id);
  }
  private candidates(what: "providesKey" | "providesCommand"): RouteCandidate[] {
    return this.links.map((l) => {
      const cap = l.capabilities;
      return {
        id: l.id,
        open: l.getState() === "open",
        anyCraft: !!l.craft,
        provides: cap && ((k) => cap[what](k)),
        activeOnly: cap && ((c) => cap.isActiveOnlyCommand(c)),
      };
    });
  }
  private followsActive(): boolean {
    return this.links.every((l) => !l.craft || l.getState() !== "open" || l.craft.followsActive());
  }
  private routeFor(key: string): Route {
    return routeKey(key, this.candidates("providesKey"), this.followsActive());
  }

  private assign(key: string, route: Route) {
    if (this.routes.get(key) === route && this.releases.has(key)) return;
    this.releases.get(key)?.();
    this.releases.delete(key);
    this.routes.set(key, route);
    const link = route === NO_ROUTE ? undefined : this.link(route);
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
