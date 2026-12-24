import { describe, expect, it } from "vitest";
import type { CraftInfo } from "../../core/links/types";
import { NO_TRAIL, chooseAll, extendTrail, landingPoint, parseGroundMapPrefs, placesOn, splitAtSeam, surfaceCraft, toggleId } from "./groundMap";

const craft = (id: string, body: string, situation: string) => ({ id, name: id, body, situation }) as CraftInfo;

describe("ground map choices", () => {
  it("starts with KSC marked and cleans what was saved", () => {
    expect(parseGroundMapPrefs(undefined)).toEqual({ craft: [], places: ["site:KSC"], trail: true, biomes: false, closeUp: true });
    expect(parseGroundMapPrefs({ craft: [{ id: "1", name: "A" }, 3], places: ["wp:X", 4], trail: false, biomes: true, closeUp: false })).toEqual({ craft: [{ id: "1", name: "A" }], places: ["wp:X"], trail: false, biomes: true, closeUp: false });
    expect(parseGroundMapPrefs({ places: [] }).places).toEqual([]);
  });
  it("toggles one id", () => {
    expect(toggleId(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleId(["a", "b"], "a")).toEqual(["b"]);
  });
});

describe("all or nothing", () => {
  it("changes only what is offered here", () => {
    const prefs = { craft: [{ id: "9", name: "Mun Base" }], places: ["wp:Mun Arch"], trail: true, biomes: false, closeUp: true };
    const here = [craft("r", "Kerbin", "Landed")];
    const places = placesOn("Kerbin", 600000, []).slice(0, 1);
    expect(chooseAll(prefs, here, places, true)).toEqual({ craft: [{ id: "r", name: "r" }, { id: "9", name: "Mun Base" }], places: ["site:KSC", "wp:Mun Arch"] });
    expect(chooseAll({ ...prefs, places: ["site:KSC", "wp:Mun Arch"] }, here, places, false)).toEqual({ craft: prefs.craft, places: ["wp:Mun Arch"] });
  });
});

describe("what can be marked", () => {
  it("lists the body's launch sites (stock bodies only), then its waypoints", () => {
    const waypoints = [{ name: "Arch", body: "Mun", lat: 1, lon: 2 }, { name: "Alpha", body: "Kerbin", lat: 3, lon: 4 }];
    const kerbin = placesOn("Kerbin", 600000, waypoints);
    expect(kerbin[0]).toMatchObject({ id: "site:KSC", kind: "site" });
    expect(kerbin.at(-1)).toEqual({ id: "wp:Alpha", name: "Alpha", kind: "waypoint", lat: 3, lon: 4 });
    expect(placesOn("Kerbin", 6371000, waypoints).map((p) => p.id)).toEqual(["wp:Alpha"]); // a planet pack's Kerbin
    expect(placesOn("Kerbin", undefined, waypoints).map((p) => p.id)).toEqual(["wp:Alpha"]);
    expect(placesOn("Mun", 200000, waypoints)).toEqual([{ id: "wp:Arch", name: "Arch", kind: "waypoint", lat: 1, lon: 2 }]);
  });
  it("uses the game's own launch sites when it has listed them", () => {
    const game = [{ name: "Woomerang", body: "Kerbin", lat: 45, lon: 136 }, { name: "Mun Pad", body: "Mun", lat: 0, lon: 0 }];
    expect(placesOn("Kerbin", 6371000, [], game).map((p) => p.id)).toEqual(["site:Woomerang"]);
    expect(placesOn("Kerbin", 600000, []).map((p) => p.id)).toEqual(["site:KSC", "site:Island Airfield"]);
  });
  it("offers craft on this body's surface, not the followed one", () => {
    const list = [craft("me", "Kerbin", "Landed"), craft("rover", "Kerbin", "landed"), craft("boat", "Kerbin", "Splashed down"), craft("sat", "Kerbin", "Orbiting"), craft("base", "Mun", "Landed")];
    expect(surfaceCraft(list, "Kerbin", "me").map((c) => c.id)).toEqual(["rover", "boat"]);
  });
});

describe("trail", () => {
  it("keeps a point each time the craft has moved far enough", () => {
    let t = extendTrail(NO_TRAIL, "Kerbin", { lat: 0, lon: 0, ut: 10 });
    expect(t.points).toHaveLength(1);
    const same = extendTrail(t, "Kerbin", { lat: 0.01, lon: 0.01, ut: 11 });
    expect(same).toBe(t);
    t = extendTrail(t, "Kerbin", { lat: 0, lon: 1, ut: 20 });
    expect(t.points).toHaveLength(2);
    expect(extendTrail(t, "Kerbin", { lat: 0, lon: 1, ut: 100 }).points).toHaveLength(3); // a minute on, still kept
  });
  it("measures across the 180° meridian the short way", () => {
    const t = extendTrail(NO_TRAIL, "Kerbin", { lat: 0, lon: 179.95, ut: 0 });
    expect(extendTrail(t, "Kerbin", { lat: 0, lon: -179.95, ut: 1 })).toBe(t);
  });
  it("starts again for another craft or body, or when time goes back", () => {
    const t = extendTrail(extendTrail(NO_TRAIL, "Kerbin", { lat: 0, lon: 0, ut: 10 }), "Kerbin", { lat: 0, lon: 5, ut: 20 });
    expect(extendTrail(t, "Mun", { lat: 1, lon: 1, ut: 30 })).toEqual({ key: "Mun", points: [{ lat: 1, lon: 1, ut: 30 }] });
    expect(extendTrail(t, "Kerbin", { lat: 1, lon: 1, ut: 5 }).points).toHaveLength(1);
  });
  it("forgets the oldest points past its limit", () => {
    let t = NO_TRAIL;
    for (let i = 0; i < 1600; i++) t = extendTrail(t, "Kerbin", { lat: 0, lon: (i % 300) - 150, ut: i * 100 });
    expect(t.points).toHaveLength(1500);
    expect(t.points.at(-1)!.ut).toBe(159900);
  });
});

describe("drawing", () => {
  it("breaks lines at the 180° meridian", () => {
    const pts = [170, 175, 179, -179, -175, 180 - 1, -170].map((lon) => ({ lat: 0, lon }));
    expect(splitAtSeam(pts).map((r) => r.map((p) => p.lon))).toEqual([[170, 175, 179], [-179, -175], [179], [-170]]);
    expect(splitAtSeam([])).toEqual([]);
  });
});

describe("landing", () => {
  const track = { impact: true, points: [{ lat: 0, lon: 0, t: 0, lap: 0 }, { lat: 1, lon: 2, t: 300, lap: 0 }] };
  it("uses Telemachus' prediction while it has one", () => {
    expect(landingPoint({ lat: 5, lon: 6, timeToImpact: 40 }, track)).toEqual({ lat: 5, lon: 6, t: 40, source: "telemachus" });
  });
  it("else where the coasting track meets the ground", () => {
    expect(landingPoint({ lat: 5, lon: 6, timeToImpact: NaN }, track)).toEqual({ lat: 1, lon: 2, t: 300, source: "coast" });
    expect(landingPoint({}, track)).toMatchObject({ source: "coast" });
  });
  it("has none in a stable orbit", () => {
    expect(landingPoint({}, { ...track, impact: false })).toBeUndefined();
    expect(landingPoint({}, undefined)).toBeUndefined();
  });
});
