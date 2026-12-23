import { describe, expect, it } from "vitest";
import { type Elements, elementsAt, positionAt } from "../../../shared/domain/orbit";
import { afterBurn, apsides, cross, dot, elementsOf, muOf, norm, planLegs, relativeInclination, relativeNodes, stateAtUT, stateOf, timeToAnomaly, unit } from "./maneuver";

const MU = 3.5316e12;
const R = 600000;
const orbit = (o: Partial<Elements> = {}): Elements => ({ sma: 700000, ecc: 0, inc: 0, lan: 0, argPe: 0, ta: 0, ...o });
const close = (a: number[], b: number[], digits = 3) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], digits));
const angle = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;

describe("state vectors", () => {
  it("puts the craft where orbit3d does, moving at the vis-viva speed", () => {
    const o = orbit({ sma: 900000, ecc: 0.2, inc: 35, lan: 70, argPe: 40, ta: 123 });
    const s = stateOf(o, MU);
    close(s.r, positionAt(o, o.ta));
    expect(norm(s.v)).toBeCloseTo(Math.sqrt(MU * (2 / norm(s.r) - 1 / o.sma)), 6);
    expect(muOf(o, norm(s.v))).toBeCloseTo(MU, -3);
  });

  it("turns position and velocity back into the same elements", () => {
    for (const o of [orbit({ sma: 900000, ecc: 0.2, inc: 35, lan: 70, argPe: 40, ta: 123 }), orbit({ sma: -2e6, ecc: 1.4, inc: 120, lan: 300, argPe: 10, ta: 30 })]) {
      const e = elementsOf(stateOf(o, MU), MU);
      expect(e.sma).toBeCloseTo(o.sma, 0);
      expect(e.ecc).toBeCloseTo(o.ecc, 9);
      expect(e.inc).toBeCloseTo(o.inc, 9);
      expect(angle(e.lan, o.lan)).toBeCloseTo(0, 6);
      expect(angle(e.argPe, o.argPe)).toBeCloseTo(0, 6);
      expect(angle(e.ta, o.ta)).toBeCloseTo(0, 6);
    }
  });

  it("counts a circular, equatorial orbit's angles from the x axis", () => {
    const o = orbit({ ta: 250 });
    const e = elementsOf(stateOf(o, MU), MU);
    expect(e.ecc).toBeCloseTo(0, 9);
    expect(angle(e.lan + e.argPe + e.ta, 250)).toBeCloseTo(0, 6);
  });
});

describe("burns", () => {
  const start = stateAtUT(orbit(), 1000, MU, "Kerbin");

  it("raises the far side with a prograde burn, and leaves the plane alone", () => {
    const after = afterBurn(start, 1000, [0, 0, 100]);
    const { pe, ap } = apsides(after, R);
    expect(pe).toBeCloseTo(100000, -1);
    expect(ap).toBeGreaterThan(230000); // about 240 km, by vis-viva
    expect(ap).toBeLessThan(250000);
    expect(after.inc).toBeCloseTo(0, 9);
    // the burn point becomes the periapsis
    expect(angle(after.argPe + elementsAt(after, 1000).ta, 0)).toBeCloseTo(0, 6);
  });

  it("tilts the orbit north with a normal burn at the node", () => {
    const after = afterBurn(start, 1000, [0, 100, 0]);
    expect(after.inc).toBeCloseTo((Math.atan2(100, Math.sqrt(MU / 700000)) * 180) / Math.PI, 3);
    const s = stateOf(elementsAt(after, 1500), MU);
    expect(s.r[2]).toBeGreaterThan(0);
  });

  it("lowers the far side with a retrograde burn and keeps periapsis with radial", () => {
    expect(apsides(afterBurn(start, 1000, [0, 0, -50]), R).pe).toBeLessThan(100000 - 50000);
    const radial = afterBurn(start, 1000, [50, 0, 0]);
    expect(radial.ecc).toBeGreaterThan(0);
    // radial out at the burn point moves the periapsis behind it
    const ta = elementsAt(radial, 1000).ta;
    expect(ta).toBeGreaterThan(0);
    expect(ta).toBeLessThan(180);
  });

  it("chains nodes and drops ones already past", () => {
    const legs = planLegs(start, [{ ut: 3000, dv: [0, 0, -100] }, { ut: 500, dv: [0, 0, 999] }, { ut: 2000, dv: [0, 0, 100] }], 1000);
    expect(legs.map((l) => l.ut)).toEqual([2000, 3000]);
    // the second burn cancels the first, nearly (it happens elsewhere on the orbit)
    expect(apsides(legs[1].after, R).pe).toBeLessThan(apsides(legs[0].after, R).pe + 1000);
    close(legs[0].pos, positionAt(elementsAt(start, 2000), elementsAt(start, 2000).ta));
  });
});

describe("timing and planes", () => {
  it("waits for a true anomaly, a whole lap at most", () => {
    const o = stateAtUT(orbit({ ta: 10 }), 0, MU);
    const period = 360 / o.motion;
    expect(timeToAnomaly(o, 0, 100)! / period).toBeCloseTo(0.25, 6);
    expect(timeToAnomaly(o, 0, 0)! / period).toBeCloseTo(35 / 36, 6);
    expect(timeToAnomaly(stateAtUT(orbit({ sma: -1e6, ecc: 2 }), 0, MU), 0, 10)).toBeUndefined();
  });

  it("measures the angle between planes", () => {
    expect(relativeInclination(orbit({ inc: 10 }), orbit({ inc: 30 }))).toBeCloseTo(20, 9);
    expect(relativeInclination(orbit({ inc: 30, lan: 0 }), orbit({ inc: 30, lan: 180 }))).toBeCloseTo(60, 9);
  });

  it("finds where the orbit rises through the target's plane", () => {
    // equatorial target: the relative nodes are the ordinary ones
    const tilted = orbit({ inc: 30, lan: 50, argPe: 20 });
    const n = relativeNodes(tilted, orbit())!;
    expect(angle(n.an, -20)).toBeCloseTo(0, 6);
    expect(angle(n.dn, 160)).toBeCloseTo(0, 6);
    // and generally: at the AN the craft sits on the target's plane, heading to its normal side
    const target = orbit({ inc: 70, lan: 200 });
    const m = relativeNodes(tilted, target)!;
    const at = stateOf({ ...tilted, ta: m.an }, MU);
    const tn = unit(cross(stateOf({ ...target, ta: 0 }, MU).r, stateOf({ ...target, ta: 0 }, MU).v));
    expect(dot(unit(at.r), tn)).toBeCloseTo(0, 9);
    expect(dot(at.v, tn)).toBeGreaterThan(0);
    expect(relativeNodes(tilted, tilted)).toBeUndefined();
  });
});
