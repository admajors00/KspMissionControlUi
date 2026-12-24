import { describe, expect, it } from "vitest";
import type { OrbitState } from "../../../shared/domain/kepler";
import type { BodyInfo } from "../../core/links/types";
import { add, norm, stateAtUT, stateOf, sub, muOfState } from "./maneuver";
import { elementsAt } from "../../../shared/domain/orbit";
import { Gravity, nearestTime, patchPoints, trajectory } from "./trajectory";

const MU_SUN = 1.1723328e18, MU_K = 3.5316e12, MU_MUN = 6.5138398e10;
const circle = (body: string, sma: number, mu: number, m0 = 0): OrbitState => ({ body, sma, ecc: 0, inc: 0, lan: 0, argPe: 0, m0, ut: 0, motion: 360 / (2 * Math.PI * Math.sqrt(sma ** 3 / mu)) });
const SUN: BodyInfo = { name: "Sun", radius: 261600000, orbit: null, mu: MU_SUN };
const KERBIN: BodyInfo = { name: "Kerbin", radius: 600000, orbit: circle("Sun", 13599840256, MU_SUN, 90), mu: MU_K };
const mun = (m0: number): BodyInfo => ({ name: "Mun", radius: 200000, orbit: circle("Kerbin", 12e6, MU_K, m0), mu: MU_MUN });

/** A transfer from a 700 km circle (periapsis toward +x at UT 0) up to the Mun's height. */
const PE = 700000, AP = 12e6;
const transfer = (() => {
  const sma = (PE + AP) / 2, ecc = (AP - PE) / (AP + PE);
  return stateAtUT({ sma, ecc, inc: 0, lan: 0, argPe: 0, ta: 0 }, 0, MU_K, "Kerbin");
})();
const tApo = Math.PI * Math.sqrt(((PE + AP) / 2) ** 3 / MU_K);
/** The Mun's mean anomaly at UT 0 that puts it `lead` degrees past the transfer's apoapsis when the craft gets there. */
const munFor = (lead: number) => mun(180 + lead - mun(0).orbit!.motion * tApo);

/** Where the craft is, from `frame`'s centre, on a patch at `ut`. */
function where(o: OrbitState, ut: number, bodies: BodyInfo[], frame: string) {
  const s = stateOf(elementsAt(o, ut), muOfState(o));
  let r = s.r, v = s.v;
  for (let at = o.body; at !== frame; ) {
    const b = bodies.find((x) => x.name === at)!;
    const p = stateOf(elementsAt(b.orbit!, ut), muOfState(b.orbit!));
    r = add(r, p.r);
    v = add(v, p.v);
    at = b.orbit!.body;
  }
  return { r, v };
}

describe("gravity", () => {
  it("sizes a sphere of influence as KSP does", () => {
    const g = new Gravity([SUN, KERBIN, mun(0)]);
    expect(g.soi("Kerbin")! / 84159286).toBeCloseTo(1, 3);
    expect(g.soi("Mun")! / 2429559).toBeCloseTo(1, 3);
    expect(g.soi("Sun")).toBe(Infinity);
    expect(g.children("Kerbin").map((c) => c.body.name)).toEqual(["Mun"]);
  });

  it("goes without a body whose gravity nothing gives", () => {
    const g = new Gravity([SUN, KERBIN, { ...mun(0), mu: undefined }]);
    expect(g.soi("Mun")).toBeUndefined();
    expect(g.children("Kerbin")).toEqual([]);
  });
});

describe("trajectory", () => {
  it("is the plain orbit, for one turn, with nothing in the way", () => {
    const o = circle("Kerbin", PE, MU_K);
    const { patches } = trajectory(o, 0, [], [SUN, KERBIN]);
    expect(patches).toHaveLength(1);
    expect(patches[0]).toMatchObject({ ends: "final", start: 0, leg: 0 });
    expect(patches[0].end).toBeCloseTo(360 / o.motion, 6);
  });

  it("enters the Mun's sphere of influence and hits it when aimed at its centre", () => {
    const bodies = [SUN, KERBIN, munFor(0)];
    const { patches } = trajectory(transfer, 0, [], bodies);
    expect(patches.map((p) => [p.orbit.body, p.ends])).toEqual([
      ["Kerbin", "encounter"],
      ["Mun", "impact"],
    ]);
    // the same place and speed either side of the boundary
    const at = patches[1].start;
    const before = where(patches[0].orbit, at, bodies, "Kerbin"), after = where(patches[1].orbit, at, bodies, "Kerbin");
    expect(norm(sub(before.r, after.r))).toBeLessThan(1);
    expect(norm(sub(before.v, after.v))).toBeLessThan(0.01);
    expect(norm(where(patches[1].orbit, at, bodies, "Mun").r) / 2429559).toBeCloseTo(1, 3);
    expect(at).toBeLessThan(tApo);
  });

  it("flies past the Mun and back out into Kerbin's", () => {
    const bodies = [SUN, KERBIN, munFor(-15)];
    const { patches } = trajectory(transfer, 0, [], bodies);
    expect(patches.map((p) => [p.orbit.body, p.ends])).toEqual([
      ["Kerbin", "encounter"],
      ["Mun", "escape"],
      ["Kerbin", "final"],
    ]);
    expect(patches[1].orbit.ecc).toBeGreaterThan(1);
    const out = patches[2].start;
    const inside = where(patches[1].orbit, out, bodies, "Kerbin"), outside = where(patches[2].orbit, out, bodies, "Kerbin");
    expect(norm(sub(inside.r, outside.r))).toBeLessThan(1);
    // the Mun changed the orbit: it isn't the transfer any more
    expect(Math.abs(patches[2].orbit.sma - transfer.sma)).toBeGreaterThan(100000);
  });

  it("escapes Kerbin into an orbit of the Sun", () => {
    const r = PE, v = 1.3 * Math.sqrt((2 * MU_K) / r);
    const fast = stateAtUT({ sma: 1 / (2 / r - (v * v) / MU_K), ecc: (r * v * v) / MU_K - 1, inc: 0, lan: 0, argPe: 0, ta: 0 }, 0, MU_K, "Kerbin");
    const bodies = [SUN, KERBIN];
    const { patches } = trajectory(fast, 0, [], bodies);
    expect(patches.map((p) => [p.orbit.body, p.ends])).toEqual([
      ["Kerbin", "escape"],
      ["Sun", "final"],
    ]);
    const at = patches[1].start;
    expect(norm(where(patches[0].orbit, at, bodies, "Kerbin").r) / 84159286).toBeCloseTo(1, 3);
    expect(norm(sub(where(patches[0].orbit, at, bodies, "Sun").r, where(patches[1].orbit, at, bodies, "Sun").r))).toBeLessThan(1);
  });

  it("burns each node round the body the craft is at then, and drops those after an impact", () => {
    const bodies = [SUN, KERBIN, munFor(-15)];
    const plain = trajectory(transfer, 0, [], bodies);
    const atMun = (plain.patches[1].start + plain.patches[1].end) / 2;
    const { patches, nodes } = trajectory(transfer, 0, [{ ut: 600, dv: [0, 0, 0] }, { ut: atMun, dv: [0, 0, -400] }], bodies);
    expect(nodes.map((n) => [n.body, n.leg])).toEqual([
      ["Kerbin", 1],
      ["Mun", 2],
    ]);
    expect(patches[0]).toMatchObject({ ends: "node", end: 600, leg: 0 });
    // slowed down by the Mun: caught by it, or down on it
    const last = patches[patches.length - 1];
    expect(last.orbit.body).toBe("Mun");
    expect(["final", "impact"]).toContain(last.ends);

    const crash = trajectory(transfer, 0, [{ ut: tApo * 3, dv: [0, 0, 10] }], [SUN, KERBIN, munFor(0)]);
    expect(crash.nodes).toEqual([]);
    expect(crash.patches.at(-1)!.ends).toBe("impact");
  });

  it("leaves out nodes in the past", () => {
    const o = circle("Kerbin", PE, MU_K);
    expect(trajectory(o, 100, [{ ut: 50, dv: [0, 0, 100] }], [SUN, KERBIN]).nodes).toEqual([]);
  });
});

describe("drawing a patch", () => {
  it("runs along the stretch flown, a time on each point", () => {
    const bodies = [SUN, KERBIN, munFor(-15)];
    const [first, , last] = trajectory(transfer, 0, [], bodies).patches;
    const pts = patchPoints(first, 1e9, 50);
    expect(pts).toHaveLength(51);
    expect(pts[0].ut).toBeCloseTo(0, 6);
    expect(pts[50].ut).toBeCloseTo(first.end, 3);
    expect(norm(sub(pts[50].pos, where(first.orbit, first.end, bodies, "Kerbin").r))).toBeLessThan(1);
    expect(pts.every((p, i) => i === 0 || p.ut > pts[i - 1].ut)).toBe(true);
    // a final closed orbit is the whole ellipse
    const ring = patchPoints(last, 1e9, 40);
    expect(norm(sub(ring[0].pos, ring[40].pos))).toBeLessThan(1);
  });

  it("finds when the craft is nearest the body", () => {
    const bodies = [SUN, KERBIN, munFor(-15)];
    const flyby = trajectory(transfer, 0, [], bodies).patches[1];
    const t = nearestTime(flyby);
    expect(t).toBeGreaterThan(flyby.start);
    expect(t).toBeLessThan(flyby.end);
    const r = (ut: number) => norm(where(flyby.orbit, ut, bodies, "Mun").r);
    expect(r(t)).toBeLessThan(r(t - 60));
    expect(r(t)).toBeLessThan(r(t + 60));
  });
});
