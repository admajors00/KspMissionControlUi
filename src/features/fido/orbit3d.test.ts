import { describe, expect, it } from "vitest";
import { project } from "../../ui/navballMath";
import { type Elements, cameraBasis, groundTrack, isHidden, meanMotion, orbitMarks, orbitOf, orbitPath, positionAt, radiusAt, spinOf, surfacePoint } from "./orbit3d";

const R = 600000;
const MU = 3.5316e12;
const DAY = 21549.425;
const RAD = Math.PI / 180;
const orbit = (o: Partial<Elements> = {}): Elements => ({ sma: 700000, ecc: 0, inc: 0, lan: 0, argPe: 0, ta: 0, ...o });
const speed = (o: Elements) => Math.sqrt(MU * (2 / radiusAt(o, o.ta) - 1 / o.sma));
const track = (o: Elements, craftLon = 0, orbits = 1, rotation = DAY) => groundTrack(o, { orbits, craftLon, bodyRadius: R, rotation, motion: meanMotion(o, speed(o))! });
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

  it("marks the apsides and nodes", () => {
    const o = orbit({ sma: 900000, ecc: 0.2, inc: 40, argPe: 70 });
    const marks = Object.fromEntries(orbitMarks(o).map((m) => [m.label, m.pos]));
    expect(Math.hypot(...marks.Pe)).toBeCloseTo(720000, 3);
    expect(Math.hypot(...marks.Ap)).toBeCloseTo(1080000, 3);
    expect(marks.AN[2]).toBeCloseTo(0, 3);
    expect(marks.DN[2]).toBeCloseTo(0, 3);
    expect(orbitMarks(orbit())).toEqual([]);
    expect(orbitMarks(hyperbola).map((m) => m.label)).toEqual(["Pe", "AN"]);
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

describe("view", () => {
  it("looks at the point below the camera, north up", () => {
    const b = cameraBasis(40, 25);
    const p = project(b, surfacePoint(25, 30, 10, R));
    expect(p.x).toBeCloseTo(0, 3);
    expect(p.y).toBeCloseTo(0, 3);
    expect(p.z).toBeCloseTo(R, 3);
    expect(project(b, [0, 0, R]).y).toBeGreaterThan(0);
    expect(project(b, surfacePoint(25, 35, 10, R)).x).toBeGreaterThan(0); // east is right
  });
  it("hides what is behind or inside the body", () => {
    expect(isHidden({ x: 0, y: 0, z: -700000 }, R)).toBe(true);
    expect(isHidden({ x: 0, y: 0, z: 100000 }, R)).toBe(true);
    expect(isHidden({ x: 0, y: 0, z: 700000 }, R)).toBe(false);
    expect(isHidden({ x: 650000, y: 0, z: -700000 }, R)).toBe(false);
  });
});
