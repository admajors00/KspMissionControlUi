import { describe, expect, it } from "vitest";
import type { Elements } from "../../../shared/domain/orbit";
import { project } from "../../ui/navballMath";
import { cameraBasis, isHidden, orbitMarks, surfacePoint } from "./orbit3d";

const R = 600000;
const orbit = (o: Partial<Elements> = {}): Elements => ({ sma: 700000, ecc: 0, inc: 0, lan: 0, argPe: 0, ta: 0, ...o });
const hyperbola = orbit({ sma: -1e6, ecc: 1.7, inc: 30 });

describe("orbit marks", () => {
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
