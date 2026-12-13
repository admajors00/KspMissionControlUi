import { describe, expect, it } from "vitest";
import { NOT_FOR_OTHER_CRAFT, routeCommand, routeKey } from "./routing";

const provides = (...keys: string[]) => (k: string) => keys.includes(k.replace(/\[.*$/, ""));

describe("routeKey", () => {
  it("uses Telemachus for everything while kRPC is off", () => {
    const ctx = { krpcOpen: false, krpcProvides: provides("v.altitude"), followsActive: true };
    expect(routeKey("v.altitude", ctx)).toBe("telemachus");
    expect(routeKey("v.anything", ctx)).toBe("telemachus");
  });
  it("prefers kRPC for keys it maps", () => {
    const ctx = { krpcOpen: true, krpcProvides: provides("v.altitude"), followsActive: false };
    expect(routeKey("v.altitude", ctx)).toBe("krpc");
  });
  it("blanks craft keys kRPC can't give while following another craft, never showing the active craft's", () => {
    const ctx = { krpcOpen: true, krpcProvides: provides(), followsActive: false };
    expect(routeKey("v.someModKey", ctx)).toBe("none");
  });
  it("falls back to Telemachus for unmapped keys when following the active craft", () => {
    expect(routeKey("v.someModKey", { krpcOpen: true, krpcProvides: provides(), followsActive: true })).toBe("telemachus");
  });
  it("keeps game-wide keys on Telemachus for any craft", () => {
    const ctx = { krpcOpen: true, krpcProvides: provides(), followsActive: false };
    for (const k of ["a.api", "t.universalTime", "b.name[1]", "m.toggleMapView"]) expect(routeKey(k, ctx)).toBe("telemachus");
  });
});

describe("routeCommand", () => {
  const base = { krpcOpen: true, krpcProvides: provides("f.stage", "f.sas"), krpcActiveOnly: (c: string) => c === "f.stage" };
  it("refuses active-only commands for another craft", () => {
    const r = routeCommand("f.stage", { ...base, followsActive: false });
    expect(r.to).toBe("reject");
  });
  it("sends active-only commands to kRPC for the active craft", () => {
    expect(routeCommand("f.stage", { ...base, followsActive: true })).toEqual({ to: "krpc" });
  });
  it("sends mapped commands with arguments to kRPC", () => {
    expect(routeCommand("f.sas[True]", { ...base, followsActive: false })).toEqual({ to: "krpc" });
  });
  it("refuses unmapped craft commands for another craft", () => {
    expect(routeCommand("f.modThing", { ...base, followsActive: false })).toEqual({ to: "reject", reason: NOT_FOR_OTHER_CRAFT });
  });
  it("sends game-wide commands to Telemachus", () => {
    expect(routeCommand("m.toggleMapView", { ...base, followsActive: false })).toEqual({ to: "telemachus" });
  });
});
