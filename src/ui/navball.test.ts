import { describe, expect, it } from "vitest";
import { angleDelta, attitudeBasis, dirFromLatLon, latLon, project, unproject } from "./navballMath";

const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-6);

describe("navball geometry", () => {
  it("puts the nose direction at the centre of the ball", () => {
    const b = attitudeBasis(90, 20, 15);
    const { lat, lon } = latLon(unproject(b, 0, 0));
    near(lat, 20);
    near(lon, 90);
  });
  it("shows the vessel's right on screen-right (south when heading east)", () => {
    const b = attitudeBasis(90, 0, 0);
    const p = project(b, dirFromLatLon(0, 180));
    near(p.x, 1);
    near(p.y, 0);
  });
  it("puts the sky above the centre when pitched up", () => {
    const b = attitudeBasis(0, 30, 0);
    near(latLon(unproject(b, 0, 1)).lat, 60);
  });
  it("tilts the horizon counter-clockwise when rolled right", () => {
    const b = attitudeBasis(0, 0, 30);
    // the zenith appears up and to the left
    const z = project(b, [0, 0, 1]);
    expect(z.x).toBeLessThan(0);
    expect(z.y).toBeGreaterThan(0);
  });
  it("wraps angle differences the short way", () => {
    expect(angleDelta(350, 10)).toBe(20);
    expect(angleDelta(10, 350)).toBe(-20);
  });
});
