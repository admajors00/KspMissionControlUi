import { describe, expect, it } from "vitest";
import { ACTIVE_CRAFT_ONLY, NOT_FOR_OTHER_CRAFT, type RouteCandidate, routeCommand, routeKey } from "./routing";

const telemachus: RouteCandidate = { id: "telemachus", open: true, anyCraft: false };
const krpc = (open: boolean, ...keys: string[]): RouteCandidate => ({
  id: "krpc",
  open,
  anyCraft: true,
  provides: (k) => keys.includes(k.replace(/\[.*$/, "")),
  activeOnly: (c) => c === "f.stage",
});

describe("routeKey", () => {
  it("uses Telemachus for everything while kRPC is off or not connected", () => {
    expect(routeKey("v.altitude", [telemachus], true)).toBe("telemachus");
    expect(routeKey("v.altitude", [krpc(false, "v.altitude"), telemachus], true)).toBe("telemachus");
  });
  it("prefers kRPC for keys it maps", () => {
    expect(routeKey("v.altitude", [krpc(true, "v.altitude"), telemachus], false)).toBe("krpc");
  });
  it("blanks craft keys kRPC can't give while following another craft, never showing the active craft's", () => {
    expect(routeKey("v.someModKey", [krpc(true), telemachus], false)).toBe("none");
  });
  it("falls back to Telemachus for unmapped keys when following the active craft", () => {
    expect(routeKey("v.someModKey", [krpc(true), telemachus], true)).toBe("telemachus");
  });
  it("keeps game-wide keys on Telemachus for any craft", () => {
    for (const k of ["a.api", "t.universalTime", "b.name[1]", "m.toggleMapView"]) expect(routeKey(k, [krpc(true), telemachus], false)).toBe("telemachus");
  });
  it("takes any number of links, in order", () => {
    const replay: RouteCandidate = { id: "replay", open: true, anyCraft: true, provides: (k) => k === "v.altitude" };
    expect(routeKey("v.altitude", [replay, krpc(true, "v.altitude"), telemachus], false)).toBe("replay");
    expect(routeKey("v.mass", [replay, krpc(true, "v.mass"), telemachus], false)).toBe("krpc");
  });
});

describe("routeCommand", () => {
  const links = [krpc(true, "f.stage", "f.sas"), telemachus];
  it("refuses active-only commands for another craft", () => {
    expect(routeCommand("f.stage", links, false)).toEqual({ reject: ACTIVE_CRAFT_ONLY });
  });
  it("sends active-only commands to kRPC for the active craft", () => {
    expect(routeCommand("f.stage", links, true)).toEqual({ to: "krpc" });
  });
  it("sends mapped commands with arguments to kRPC", () => {
    expect(routeCommand("f.sas[True]", links, false)).toEqual({ to: "krpc" });
  });
  it("refuses unmapped craft commands for another craft", () => {
    expect(routeCommand("f.modThing", links, false)).toEqual({ reject: NOT_FOR_OTHER_CRAFT });
  });
  it("sends game-wide commands to Telemachus", () => {
    expect(routeCommand("m.toggleMapView", links, false)).toEqual({ to: "telemachus" });
  });
  it("says so when there is no link at all", () => {
    expect(routeCommand("f.stage", [], true)).toEqual({ reject: "NO LINK" });
  });
});
