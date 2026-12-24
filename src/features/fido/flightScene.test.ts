import { describe, expect, it } from "vitest";
import type { OrbitState } from "../../../shared/domain/kepler";
import type { BodyInfo } from "../../core/links/types";
import type { Vec3 } from "../../ui/navballMath";
import { placeFlight } from "./flightScene";
import { norm, stateAtUT, sub } from "./maneuver";
import { trajectory } from "./trajectory";

const MU_SUN = 1.1723328e18, MU_K = 3.5316e12, MU_MUN = 6.5138398e10;
const circle = (body: string, sma: number, mu: number, m0 = 0): OrbitState => ({ body, sma, ecc: 0, inc: 0, lan: 0, argPe: 0, m0, ut: 0, motion: 360 / (2 * Math.PI * Math.sqrt(sma ** 3 / mu)) });
const PE = 700000, AP = 12e6;
const transfer = stateAtUT({ sma: (PE + AP) / 2, ecc: (AP - PE) / (AP + PE), inc: 0, lan: 0, argPe: 0, ta: 0 }, 0, MU_K, "Kerbin");
const tApo = Math.PI * Math.sqrt(((PE + AP) / 2) ** 3 / MU_K);
const bodies: BodyInfo[] = [
  { name: "Sun", radius: 261600000, orbit: null, mu: MU_SUN },
  { name: "Kerbin", radius: 600000, orbit: circle("Sun", 13599840256, MU_SUN, 90), mu: MU_K },
  { name: "Mun", radius: 200000, orbit: circle("Kerbin", 12e6, MU_K, 180 - 15 - circle("Kerbin", 12e6, MU_K).motion * tApo), mu: MU_MUN },
];
const radiusOf = (n: string) => bodies.find((b) => b.name === n)!.radius;
const gap = (a: Vec3, b: Vec3) => norm(sub(a, b));
const onKerbin = { bodies, centre: "Kerbin", body: "Kerbin", from: [0, 0, 0] as Vec3, now: 0, radiusOf };

describe("the predicted path on the map", () => {
  it("cuts the orbit at the Mun's SOI and draws the flyby and the way back on from there, joined up", () => {
    const f = placeFlight(trajectory(transfer, 0, [], bodies), onKerbin);
    expect(f.leaves).toBeGreaterThan(tApo / 2);
    expect(f.leaves).toBeLessThan(2 * tApo);
    expect(f.orbit![0]).toEqual(expect.arrayContaining([expect.closeTo(PE, 0)]));
    expect(f.coast).toHaveLength(2);
    expect(gap(f.orbit!.at(-1)!, f.coast[0][0])).toBeLessThan(1000);
    expect(gap(f.coast[0].at(-1)!, f.coast[1][0])).toBeLessThan(1000);
    expect(f.changes.map((c) => c.label)).toEqual(["SOI MUN", "SOI KERBIN"]);
    expect(f.ghosts).toHaveLength(1);
    expect(f.ghosts[0].label).toMatch(/^MUN T\+/);
    // the ghost is where the Mun is when the craft is nearest it, close to the flyby's path
    expect(Math.min(...f.coast[0].map((p) => gap(p, f.ghosts[0].pos)))).toBeLessThan(400000);
    expect(f.notes).toEqual([expect.stringMatching(/^ENTERS MUN SOI IN /)]);
  });

  it("marks the nodes and says what the plan meets", () => {
    const circleLow = stateAtUT({ sma: PE, ecc: 0, inc: 0, lan: 0, argPe: 0, ta: 0 }, 0, MU_K, "Kerbin");
    const v = Math.sqrt(MU_K / PE), vt = Math.sqrt(MU_K * (2 / PE - 1 / ((PE + AP) / 2)));
    const f = placeFlight(trajectory(circleLow, 0, [{ ut: 0, dv: [0, 0, vt - v] }], bodies), { ...onKerbin, draftUt: 0 });
    expect(f.orbit).toBeUndefined(); // the current orbit isn't left: drawn whole, as before
    expect(f.nodes).toEqual([{ pos: expect.anything(), label: "DRAFT", draft: true }]);
    expect(f.plans[0].draft).toBe(true);
    expect(f.plans.length).toBeGreaterThan(1);
    expect(f.notes).toEqual([expect.stringMatching(/^PLAN: ENTERS MUN SOI IN /)]);
  });

  it("leaves out patches round bodies that aren't on the map", () => {
    const f = placeFlight(trajectory(transfer, 0, [], bodies), { ...onKerbin, centre: "Mun", from: undefined });
    expect(f.orbit).toBeUndefined();
    expect(f.coast).toHaveLength(1); // the flyby, round the Mun at the middle
    expect(f.ghosts).toEqual([]);
    // where it comes in, placed on the flyby: Kerbin's side of it isn't on this map
    expect(f.changes.map((c) => c.label)).toEqual(["SOI MUN", "SOI KERBIN"]);
    expect(norm(f.changes[0].pos) / 2429559).toBeCloseTo(1, 2);
  });
});
