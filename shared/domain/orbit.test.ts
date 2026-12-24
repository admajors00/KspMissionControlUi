import { describe, expect, it } from "vitest";
import { meanAnomaly, trueAnomaly } from "./kepler";
import { type Elements, groundTrack, meanMotion, measuredRadius, onGround, orbitOf, orbitPath, orbitStatus, positionAt, radiusAt, spinOf } from "./orbit";

const R = 600000;
const MU = 3.5316e12;
const DAY = 21549.425;
const RAD = Math.PI / 180;
const orbit = (o: Partial<Elements> = {}): Elements => ({ sma: 700000, ecc: 0, inc: 0, lan: 0, argPe: 0, ta: 0, ...o });
const speed = (o: Elements) => Math.sqrt(MU * (2 / radiusAt(o, o.ta) - 1 / o.sma));
const track = (o: Elements, craftLon = 0, orbits = 1, rotation = DAY) => groundTrack(o, { orbits, craftLon, bodyRadius: R, rotation, motion: meanMotion(o, speed(o))! });
/** Where the craft is on its orbit `t` seconds from now. */
const trueAnomalyAtTime = (o: Elements, t: number) => trueAnomaly(o.ecc, meanAnomaly(o.ecc, o.ta) + t * meanMotion(o, speed(o))!);
const hyperbola = orbit({ sma: -1e6, ecc: 1.7, inc: 30 });

describe("orbit geometry", () => {
  it("refuses elements that aren't an orbit", () => {
    expect(orbitOf({ sma: 700000, ecc: 0 })).toBeUndefined();
    expect(orbitOf(orbit({ sma: NaN }))).toBeUndefined();
    expect(orbitOf(orbit({ ecc: 1 }))).toBeUndefined();
    expect(orbitOf(orbit({ ecc: 1.5 }))).toBeUndefined(); // an escape orbit has a negative semi-major axis
    expect(orbitOf(hyperbola)).toEqual(hyperbola);
  });

  it("goes east and climbs north from the ascending node", () => {
    const o = orbit({ inc: 50, lan: 90 });
    const at = positionAt(o, 0);
    expect(at[0]).toBeCloseTo(0, 3);
    expect(at[1]).toBeCloseTo(700000, 3);
    const next = positionAt(o, 1);
    expect(next[0]).toBeLessThan(0); // east of longitude 90 is -x
    expect(next[2]).toBeGreaterThan(0);
    const top = positionAt(o, 90);
    expect(Math.asin(top[2] / 700000) / RAD).toBeCloseTo(50, 6);
  });

  it("draws an ellipse closed and an escape trajectory open and finite", () => {
    const ring = orbitPath(orbit({ ecc: 0.3, inc: 20 }), R);
    ring[0].forEach((v, i) => expect(v).toBeCloseTo(ring[ring.length - 1][i], 3));
    const open = orbitPath(hyperbola, R);
    expect(open.every((p) => Math.hypot(...p) < 1e7)).toBe(true);
    expect(Math.hypot(...open[0])).toBeGreaterThan(2e6);
  });
});

describe("time along the orbit", () => {
  it("gets the mean motion from the speed", () => {
    const period = 2 * Math.PI * Math.sqrt(900000 ** 3 / MU);
    const o = orbit({ sma: 900000, ecc: 0.2, ta: 130 });
    expect(360 / meanMotion(o, speed(o))!).toBeCloseTo(period, 3);
    expect(meanMotion(hyperbola, speed(hyperbola))).toBeCloseTo(Math.sqrt(MU / 1e18) / RAD, 9);
    expect(meanMotion(o, 0)).toBeUndefined();
  });
});

describe("ground track", () => {
  it("starts under the craft, whatever the body's orientation", () => {
    const o = orbit({ inc: 51.6, lan: 33, ta: 77 });
    const [first] = track(o, -74.5).points;
    expect(first.lon).toBeCloseTo(-74.5, 6);
    expect(first.lat).toBeCloseTo(Math.asin(positionAt(o, 77)[2] / 700000) / RAD, 6);
    expect(first.t).toBeCloseTo(0, 6);
    expect(spinOf(o, -74.5)).not.toBeCloseTo(0, 1);
  });
  it("shifts west each orbit by as much as the body turned", () => {
    const o = orbit({ inc: 51.6 });
    const { points } = track(o, 10);
    const last = points[points.length - 1];
    const period = 2 * Math.PI * Math.sqrt(700000 ** 3 / MU);
    expect(last.t).toBeCloseTo(period, 3);
    expect(last.lon).toBeCloseTo(10 - (period / DAY) * 360, 4);
    expect(Math.max(...points.map((p) => p.lat))).toBeCloseTo(51.6, 1);
  });
  it("numbers the laps", () => {
    const { points } = track(orbit({ inc: 10, ta: 200 }), 0, 3);
    expect([...new Set(points.map((p) => p.lap))]).toEqual([0, 1, 2]);
  });
  it("stands still for a synchronous orbit", () => {
    const sma = (MU * (DAY / (2 * Math.PI)) ** 2) ** (1 / 3);
    const { points } = track(orbit({ sma }), 25);
    expect(points.every((p) => Math.abs(p.lon - 25) < 1e-3)).toBe(true);
  });
  it("ends where the craft comes down", () => {
    const o = orbit({ sma: 500000, ecc: 0.4, inc: 5, ta: 170 }); // periapsis well underground
    const { points, impact } = track(o);
    expect(impact).toBe(true);
    expect(points[points.length - 1].t).toBeGreaterThan(0);
    expect(points[points.length - 1].lap).toBe(0);
  });
  it("ends on the point where the orbit meets sea level", () => {
    const o = orbit({ sma: 500000, ecc: 0.4, inc: 5, ta: 170 });
    const { points } = track(o);
    const last = points[points.length - 1];
    const prev = points[points.length - 2];
    expect(last.t).toBeGreaterThan(prev.t);
    const ta = trueAnomalyAtTime(o, last.t);
    expect(radiusAt(o, ta)).toBeCloseTo(R, -1);
  });
  it("comes down sooner on high ground", () => {
    const o = orbit({ sma: 500000, ecc: 0.4, inc: 5, ta: 170 });
    const flat = track(o).points.at(-1)!;
    const motion = meanMotion(o, speed(o))!;
    const hills = groundTrack(o, { orbits: 1, craftLon: 0, bodyRadius: R, rotation: DAY, motion, heightAt: () => 5000 });
    expect(hills.impact).toBe(true);
    expect(hills.points.at(-1)!.t).toBeLessThan(flat.t);
    expect(radiusAt(o, trueAnomalyAtTime(o, hills.points.at(-1)!.t))).toBeCloseTo(R + 5000, -1);
    // terrain that never rises high enough changes nothing
    expect(groundTrack(o, { orbits: 1, craftLon: 0, bodyRadius: R, rotation: DAY, motion, heightAt: () => 0 })).toEqual(track(o));
  });
  it("stays finite on escape trajectories and very slow orbits", () => {
    for (const o of [hyperbola, { ...hyperbola, ta: 330 }, orbit({ sma: 5e7, ecc: 0.95 })]) {
      const { points, impact } = track(o, 0, 3);
      expect(impact).toBe(false);
      expect(points.length).toBeGreaterThan(5);
      expect(points.length).toBeLessThan(5000);
      expect(points.every((p) => Number.isFinite(p.lat + p.lon + p.t) && p.t >= -1e-6)).toBe(true);
    }
  });
});

describe("craft on the ground", () => {
  it("knows KSP's, kRPC's and the mock's wording", () => {
    for (const s of ["Standing by to launch", "Landed", "Splashed down", "Pre-Launch", "preLaunch", "PRELAUNCH", "landed"]) expect(onGround(s)).toBe(true);
    for (const s of ["Orbiting", "On sub-orbital trajectory", "Flying near the Launch Pad", "subOrbital"]) expect(onGround(s)).toBe(false);
  });
});

describe("map helpers", () => {
  it("measures a body's radius to three figures, only when positive", () => {
    expect(measuredRadius(700123, 100000)).toBe(600000);
    expect(measuredRadius(100, 200)).toBeUndefined();
  });
  it("says what the craft's path is", () => {
    const el = { sma: 700000, ecc: 0, inc: 12.34, lan: 0, argPe: 0, ta: 0 };
    expect(orbitStatus(true, el)).toBe("ON THE SURFACE");
    expect(orbitStatus(false, undefined)).toBe("NO ORBIT SOLUTION");
    expect(orbitStatus(false, { ...el, ecc: 1.2, sma: -700000 })).toBe("ESCAPE TRAJECTORY");
    expect(orbitStatus(false, el)).toBe("INC 12.3°");
  });
});
