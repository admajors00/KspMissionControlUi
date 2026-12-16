import { describe, expect, it } from "vitest";
import { LinkRouter } from "./LinkRouter";
import type { CommandResult, LinkState, RoutableLink, TelemetryValues } from "./types";

type Listener<T> = (v: T) => void;

/** A link that records what it was asked for and lets the test push values and change state. */
class FakeLink {
  subs = new Map<string, number>();
  ran: string[] = [];
  state: LinkState = "open";
  following = true;
  private values = new Set<Listener<TelemetryValues>>();
  private states = new Set<Listener<LinkState>>();
  private crafts = new Set<() => void>();
  capabilities?: FakeLink;
  craft?: FakeLink;
  /** With `keys`: a link like kRPC, which lists what it provides and can follow any craft. */
  constructor(readonly id: string, private readonly keys?: string[], private readonly activeOnly: string[] = []) {
    if (keys) this.capabilities = this.craft = this;
  }
  subscribe(keys: readonly string[]) {
    for (const k of keys) this.subs.set(k, (this.subs.get(k) ?? 0) + 1);
    return () => {
      for (const k of keys) {
        const n = (this.subs.get(k) ?? 1) - 1;
        if (n) this.subs.set(k, n);
        else this.subs.delete(k);
      }
    };
  }
  onValues(l: Listener<TelemetryValues>) {
    this.values.add(l);
    return () => void this.values.delete(l);
  }
  onState(l: Listener<LinkState>) {
    this.states.add(l);
    return () => void this.states.delete(l);
  }
  onCraftChange(l: () => void) {
    this.crafts.add(l);
    return () => void this.crafts.delete(l);
  }
  async run(c: string): Promise<CommandResult> {
    this.ran.push(c);
    return { command: c, value: 0 };
  }
  getState() { return this.state; }
  followsActive() { return this.following; }
  providesKey(k: string) { return this.keys!.includes(k); }
  providesCommand(c: string) { return this.keys!.includes(c.replace(/\[.*$/, "")); }
  isActiveOnlyCommand(c: string) { return this.activeOnly.includes(c.replace(/\[.*$/, "")); }
  push(v: TelemetryValues) { for (const l of this.values) l(v); }
  setState(s: LinkState) { this.state = s; for (const l of this.states) l(s); }
  follow(active: boolean) { this.following = active; for (const l of this.crafts) l(); }
}

function setup() {
  const tm = new FakeLink("telemachus");
  const kr = new FakeLink("krpc", ["v.altitude", "f.sas", "f.stage"], ["f.stage"]);
  const router = new LinkRouter([kr, tm] as unknown as RoutableLink[]);
  const seen: TelemetryValues[] = [];
  router.onValues((v) => seen.push(v));
  return { tm, kr, router, seen };
}

describe("LinkRouter", () => {
  it("subscribes each key on the link that answers it", () => {
    const { tm, kr, router } = setup();
    router.subscribe(["v.altitude", "v.modKey", "t.universalTime"]);
    expect([...kr.subs.keys()]).toEqual(["v.altitude"]);
    expect([...tm.subs.keys()].sort()).toEqual(["t.universalTime", "v.modKey"]);
  });

  it("forwards a key's values only from its assigned link", () => {
    const { tm, kr, router, seen } = setup();
    router.subscribe(["v.altitude"]);
    tm.push({ "v.altitude": 111 }); // the active craft, via Telemachus: ignored
    kr.push({ "v.altitude": 222 });
    expect(seen).toEqual([{ "v.altitude": 222 }]);
  });

  it("re-routes when the browser starts following another craft, blanking what nobody can answer", () => {
    const { tm, kr, router, seen } = setup();
    router.subscribe(["v.modKey"]);
    expect(router.routeOf("v.modKey")).toBe("telemachus");
    kr.follow(false);
    expect(router.routeOf("v.modKey")).toBe("none");
    expect(tm.subs.has("v.modKey")).toBe(false);
    expect(seen.at(-1)).toEqual({ "v.modKey": null });
  });

  it("moves kRPC keys to Telemachus when kRPC drops", () => {
    const { tm, kr, router } = setup();
    router.subscribe(["v.altitude"]);
    kr.setState("closed");
    expect(router.routeOf("v.altitude")).toBe("telemachus");
    expect(kr.subs.size).toBe(0);
    expect(tm.subs.has("v.altitude")).toBe(true);
  });

  it("releases a key only when its last subscriber goes", () => {
    const { kr, router } = setup();
    const a = router.subscribe(["v.altitude"]);
    const b = router.subscribe(["v.altitude"]);
    a();
    expect(kr.subs.has("v.altitude")).toBe(true);
    b();
    expect(kr.subs.has("v.altitude")).toBe(false);
  });

  it("routes commands and refuses ones the followed craft can't take", async () => {
    const { tm, kr, router } = setup();
    kr.follow(false);
    expect((await router.run("f.sas[True]")).error).toBeUndefined();
    expect((await router.run("f.stage")).error).toMatch(/ACTIVE/);
    expect((await router.run("f.modThing")).error).toBeDefined();
    expect((await router.run("m.toggleMapView")).error).toBeUndefined();
    expect(kr.ran).toEqual(["f.sas[True]"]);
    expect(tm.ran).toEqual(["m.toggleMapView"]);
  });
});
