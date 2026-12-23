import { describe, expect, it } from "vitest";
import type { Elements } from "../../../shared/domain/orbit";
import { planLegs, stateAtUT } from "./maneuver";
import { closestApproach, orbitAtTime, relativeVelocity } from "./rendezvous";

const MU = 3.5316e12;
const orbit = (o: Partial<Elements> = {}): Elements => ({ sma: 700000, ecc: 0, inc: 0, lan: 0, argPe: 0, ta: 0, ...o });
const at = (o: Partial<Elements>) => stateAtUT(orbit(o), 0, MU, "Kerbin");

describe("relative velocity", () => {
  const v = Math.sqrt(MU / 700000);
  it("is all prograde for a slower target above, moving the same way", () => {
    const [x, y, z] = relativeVelocity(at({}), at({ sma: 700000, ecc: 0.1, argPe: 180, ta: 180 }), 0);
    // the target is at apoapsis, above the craft and moving slower, the same way
    expect(x).toBeCloseTo(0, 6);
    expect(y).toBeCloseTo(0, 6);
    expect(z).toBeCloseTo(v - Math.sqrt(MU * (2 / 770000 - 1 / 700000)), 3);
  });

  it("splits a crossing into its normal and prograde parts", () => {
    const [x, y, z] = relativeVelocity(at({}), at({ inc: 30 }), 0);
    expect(x).toBeCloseTo(0, 6);
    // the target heads 30° north of the craft: relative to it the craft goes south (antinormal) and a little faster
    expect(y).toBeCloseTo(-v * Math.sin(Math.PI / 6), 6);
    expect(z).toBeCloseTo(v - v * Math.cos(Math.PI / 6), 6);
  });

  it("shows the radial part of an eccentric target's motion", () => {
    // target 90° past periapsis, climbing away: relative to it the craft falls (radial in)
    expect(relativeVelocity(at({ ta: 90 }), at({ ecc: 0.1, ta: 90 }), 0)[0]).toBeLessThan(0);
  });
});

describe("closest approach", () => {
  it("finds a craft just ahead on the same orbit, at its distance", () => {
    const a = closestApproach(at({}), [], at({ ta: 1 }), 0)!;
    expect(a.distance).toBeCloseTo(2 * 700000 * Math.sin(Math.PI / 360), 0);
    // their velocities point 1° apart
    expect(a.speed).toBeCloseTo(2 * Math.sqrt(MU / 700000) * Math.sin(Math.PI / 360), 6);
  });

  it("meets a target where the orbits cross", () => {
    // crossing planes, timed to arrive at the line of nodes (90° on) together
    const a = closestApproach(at({ ta: 0 }), [], at({ inc: 30, lan: 90, ta: -90 }), 0)!;
    const lap = 2 * Math.PI * Math.sqrt(700000 ** 3 / MU);
    expect(a.distance).toBeLessThan(1);
    // both reach the line of nodes a quarter lap on
    expect(a.ut / lap).toBeCloseTo(0.25, 3);
    expect(a.speed).toBeCloseTo(2 * Math.sqrt(MU / 700000) * Math.sin((15 * Math.PI) / 180), 0);
  });

  it("follows the planned nodes", () => {
    const craft = at({});
    const target = at({ sma: 800000, ta: 60 });
    const without = closestApproach(craft, [], target, 0)!;
    // a Hohmann-ish raise to the target's height brings them together
    const legs = planLegs(craft, [{ ut: 100, dv: [0, 0, 300] }], 0);
    expect(orbitAtTime(craft, legs, 50)).toBe(craft);
    expect(orbitAtTime(craft, legs, 150)).toBe(legs[0].after);
    const withNode = closestApproach(craft, legs, target, 0)!;
    expect(withNode.distance).not.toBeCloseTo(without.distance, -3);
  });

  it("finds the next pass, not \"now\", when the craft are drifting apart", () => {
    // same orbit size, planes 30° apart, the target 1° ahead: they part now and close again at the far node
    const a = closestApproach(at({ ta: 0 }), [], at({ inc: 30, ta: 1 }), 0)!;
    const lap = 2 * Math.PI * Math.sqrt(700000 ** 3 / MU);
    expect(a.ut / lap).toBeCloseTo(0.5, 2);
    expect(a.distance).toBeLessThan(13000);
  });

  it("looks further ahead when this orbit holds no pass, and gives up past the look-ahead", () => {
    // slightly eccentric target: the gap breathes once a lap while the craft slowly laps it
    const near = closestApproach(at({ ta: 0 }), [], at({ sma: 705000, ecc: 0.01, argPe: 180, ta: -2 }), 0)!;
    expect(near).toBeDefined();
    expect(near.ut).toBeGreaterThan(0);
    // round, coplanar and drifting apart: the craft won't come back round for about 70 laps
    expect(closestApproach(at({ ta: 0 }), [], at({ sma: 707000, ta: -1 }), 0)).toBeUndefined();
  });

  it("has nothing to say on an escape", () => {
    expect(closestApproach(at({ sma: -1e6, ecc: 2 }), [], at({ sma: -1e6, ecc: 2 }), 0)).toBeUndefined();
  });
});
