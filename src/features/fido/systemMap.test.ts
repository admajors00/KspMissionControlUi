import { describe, expect, it } from "vitest";
import { mockBodyOrbit } from "../../../mock/bodies";
import type { OrbitState } from "../../../shared/domain/kepler";
import type { BodyInfo, CraftInfo } from "../../core/links/types";
import { bodyPositions, bodyTree, chosenCraft, onGround, parseMapPrefs, placeOrbit, spinAt, toggleCraft } from "./systemMap";

const orbit = (body: string, sma: number, o: Partial<OrbitState> = {}): OrbitState => ({ body, sma, ecc: 0, inc: 0, lan: 0, argPe: 0, m0: 0, ut: 0, motion: 1, ...o });
const bodies: BodyInfo[] = [
  { name: "Minmus", radius: 60, orbit: orbit("Kerbin", 47000) },
  { name: "Mun", radius: 200, orbit: orbit("Kerbin", 12000) },
  { name: "Sun", radius: 9000, orbit: null },
  { name: "Kerbin", radius: 600, rotation: 100, spin: { ut: 10, angle: 90 }, orbit: orbit("Sun", 1e6) },
  { name: "Duna", radius: 320, orbit: orbit("Sun", 2e6) },
];
const craft = (id: string, name = id) => ({ id, name }) as CraftInfo;

describe("body positions", () => {
  it("places what goes round the centre, moons of planets included", () => {
    const at = bodyPositions(bodies, "Sun", 90);
    expect(at.get("Sun")).toEqual([0, 0, 0]);
    expect(at.get("Kerbin")![1]).toBeCloseTo(1e6, 3);
    expect(at.get("Mun")![1]).toBeCloseTo(1e6 + 12000, 3);
    expect(at.size).toBe(5);
  });
  it("leaves out what the centre goes round, and its neighbours", () => {
    expect([...bodyPositions(bodies, "Kerbin", 0).keys()].sort()).toEqual(["Kerbin", "Minmus", "Mun"]);
    expect([...bodyPositions([], "Kerbin", 0).keys()]).toEqual(["Kerbin"]);
  });
  it("puts a craft on its orbit round its own body", () => {
    const at = bodyPositions(bodies, "Kerbin", 0);
    const p = placeOrbit(orbit("Mun", 300, { m0: 180 }), 0, at, () => 200)!;
    expect(p.around).toEqual([12000, 0, 0]);
    expect(p.pos[0]).toBeCloseTo(11700, 6);
    expect(p.path.every((x) => Math.abs(Math.hypot(x[0] - 12000, x[1], x[2]) - 300) < 1e-6)).toBe(true);
    expect(placeOrbit(orbit("Duna", 400), 0, at, () => 1)).toBeNull();
  });
  it("turns a body with time", () => {
    expect(spinAt(bodies[3], 35)).toBeCloseTo(180, 9);
    expect(spinAt(bodies[0], 35)).toBeUndefined();
  });
  it("lists the system as a tree, nearest first", () => {
    expect(bodyTree(bodies).map((b) => `${b.depth}${b.name}`)).toEqual(["0Sun", "1Kerbin", "2Mun", "2Minmus", "1Duna"]);
  });
  it("agrees with the mock that Kerbin's year is about 106 of its days", () => {
    expect(mockBodyOrbit("Kerbin", 0)!.period / 86400).toBeCloseTo(106.5, 0);
  });
});

describe("craft on the ground", () => {
  it("knows KSP's, kRPC's and the mock's wording", () => {
    for (const s of ["Standing by to launch", "Landed", "Splashed down", "Pre-Launch", "preLaunch", "PRELAUNCH", "landed"]) expect(onGround(s)).toBe(true);
    for (const s of ["Orbiting", "On sub-orbital trajectory", "Flying near the Launch Pad", "subOrbital"]) expect(onGround(s)).toBe(false);
  });
});

describe("chosen craft", () => {
  const list = [craft("1", "Relay"), craft("2", "Relay"), craft("3", "Station")];
  it("finds choices by id, and by name once ids have changed", () => {
    expect(chosenCraft([{ id: "2", name: "Relay" }], list)).toEqual([list[1]]);
    expect(chosenCraft([{ id: "9", name: "Station" }], list)).toEqual([list[2]]);
    expect(chosenCraft([{ id: "3", name: "Relay" }], list)).toEqual([list[0]]); // id now means another craft
    expect(chosenCraft([{ id: "8", name: "Relay" }, { id: "9", name: "Relay" }], list)).toEqual([list[0], list[1]]);
    expect(chosenCraft([{ id: "9", name: "Gone" }], list)).toEqual([]);
  });
  it("shows and hides one, remembering craft that aren't flying now", () => {
    const gone = { id: "9", name: "Gone" };
    const on = toggleCraft([gone], list, list[0]);
    expect(on).toEqual([{ id: "1", name: "Relay" }, gone]);
    expect(toggleCraft(on, list, list[0])).toEqual([gone]);
  });
  it("cleans saved settings", () => {
    expect(parseMapPrefs(null)).toEqual({ centre: "", bodies: true, mine: true, craft: [] });
    expect(parseMapPrefs({ centre: 4, bodies: false, craft: [null, { id: "1", name: "A", x: 1 }, { id: 2 }] })).toEqual({ centre: "", bodies: false, mine: true, craft: [{ id: "1", name: "A" }] });
  });
});
