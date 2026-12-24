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

import { aimMarkers, basisFromTelemachus, navMarkers } from "./navballMath";

describe("Telemachus roll convention", () => {
  it("shows east on the right of the ball for a rocket on the pad (KSP reports roll -90)", () => {
    // VAB rocket on the pad: heading 90, pitch 90, Telemachus roll -90; KSP's D key (yaw right) tips it east.
    const b = basisFromTelemachus(90, 90, -90);
    const east = project(b, [0, 1, 0]);
    expect(east.x).toBeGreaterThan(0.99);
    // and screen-up (the vessel's top) points south: N sits at the bottom of the ball
    expect(project(b, [1, 0, 0]).y).toBeLessThan(-0.99);
  });
});

describe("navball markers", () => {
  const R = 600000 + 80000;
  // KSP orbit frame: z = spin axis. Equatorial, eastward circular orbit at 80 km.
  const pos: [number, number, number] = [R, 0, 0];
  const vel: [number, number, number] = [0, 2279, 0];
  const find = (ms: ReturnType<typeof navMarkers>, k: string) => ms.find((m) => m.kind === k)!.dir;

  it("puts orbital prograde due east on the horizon, normal north, radial out at the zenith", () => {
    const ms = navMarkers(pos, vel, "ORB");
    const pro = latLon(find(ms, "prograde"));
    near(pro.lat, 0);
    near(pro.lon, 90);
    const nrm = latLon(find(ms, "normal"));
    near(nrm.lat, 0);
    near(nrm.lon, 0);
    near(latLon(find(ms, "radialOut")).lat, 90);
    near(latLon(find(ms, "radialIn")).lat, -90);
    near(latLon(find(ms, "antinormal")).lon, 180);
  });

  it("removes the ground's rotation in surface mode", () => {
    // sitting on the equator: orbital velocity is exactly the surface rotation, so no surface prograde
    const rot = 21549.425;
    const ground: [number, number, number] = [0, (2 * Math.PI * 600000) / rot, 0];
    const ms = navMarkers([600000, 0, 0], ground, "SRF", rot);
    expect(ms.find((m) => m.kind === "prograde")).toBeUndefined();
    // climbing straight up at 100 m/s while riding the ground: surface prograde is the zenith
    const up = navMarkers([600000, 0, 0], [100, ground[1], 0], "SRF", rot);
    near(latLon(find(up, "prograde")).lat, 90);
  });
});

describe("maneuver and target markers", () => {
  it("draws the burn, the target and its opposite, as unit directions", () => {
    expect(aimMarkers([0, 50, 0], [300, 0, -400])).toEqual([
      { kind: "target", dir: [0.6, 0, -0.8] },
      { kind: "antitarget", dir: [-0.6, -0, 0.8] },
      { kind: "maneuver", dir: [0, 1, 0] },
    ]);
  });
  it("draws nothing without a node or a target", () => {
    expect(aimMarkers(null, undefined)).toEqual([]);
    expect(aimMarkers([0, 0, 0], [0, 0, 0])).toEqual([]);
  });
});
