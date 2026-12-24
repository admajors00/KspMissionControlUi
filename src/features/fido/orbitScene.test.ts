import { describe, expect, it, vi } from "vitest";
import type { OrbitState } from "../../../shared/domain/kepler";
import { radiusAt } from "../../../shared/domain/orbit";
import { stateAtUT } from "./maneuver";
import { type OrbitSceneInput, orbitScene } from "./orbitScene";

const R = 600000;
const MU = 3.5316e12;
const DAY = 21549.425;
const circular = { sma: 700000, ecc: 0, inc: 30, lan: 0, argPe: 0, ta: 0 };
const speed = Math.sqrt(MU * (2 / radiusAt(circular, 0) - 1 / circular.sma));
const state = (o: Partial<OrbitState> = {}): OrbitState => ({ body: "Kerbin", sma: 700000, ecc: 0, inc: 30, lan: 0, argPe: 0, m0: 0, ut: 0, motion: 360 / (2 * Math.PI * Math.sqrt(700000 ** 3 / MU)), ...o });
const input = (o: Partial<OrbitSceneInput> = {}): OrbitSceneInput => ({
  body: "Kerbin",
  table: { radius: R, rotation: DAY, atmo: 70000 },
  elements: circular,
  lat: 0,
  lon: -74,
  alt: 100000,
  speed,
  ut: 0,
  situation: "Orbiting",
  name: "Ship",
  prefs: { centre: "", bodies: true, mine: true, craft: [] },
  bodies: [],
  others: [],
  chosen: [],
  orbits: {},
  plan: { orbit: state(), now: 0, inOrbit: true, target: undefined },
  nodes: [],
  trackOrbits: 2,
  approach: () => undefined,
  ...o,
});

describe("3D orbit map scene", () => {
  it("draws the craft on its orbit round its body, with the ground track and KSC", () => {
    const { scene, notes, centre, grounded } = orbitScene(input());
    expect(centre).toBe("Kerbin");
    expect(grounded).toBe(false);
    expect(scene.bodyRadius).toBe(R);
    expect(scene.atmosphere).toBe(70000);
    expect(scene.orbit!.length).toBeGreaterThan(10);
    expect(scene.craft!.label).toBe("Ship");
    expect(scene.track).toBeDefined();
    expect(scene.landmarks).toEqual([expect.objectContaining({ label: "KSC" })]);
    expect(notes.slice(0, 2)).toEqual(["INC 30.0°", "0.0°N 74.0°W"]);
  });

  it("on the ground, shows where the craft stands but no orbit", () => {
    const { scene, notes, grounded } = orbitScene(input({ situation: "Landed" }));
    expect(grounded).toBe(true);
    expect(scene.orbit).toBeUndefined();
    expect(scene.craft).toBeDefined();
    expect(notes[0]).toBe("ON THE SURFACE");
  });

  it("works out the radius of a body nothing describes from the orbit and the altitude", () => {
    const { scene } = orbitScene(input({ body: "Planet X", table: undefined }));
    expect(scene.bodyRadius).toBe(600000);
    expect(orbitScene(input({ body: "Planet X", table: undefined, alt: 200000 })).scene.bodyRadius).toBe(500000);
  });

  it("asks for the closest approach once, only with both in orbit round the same body", () => {
    const target = { name: "Station", orbit: state({ sma: 720000, m0: 40 }), inOrbit: true, sameBody: true };
    const approach = vi.fn(() => ({ ut: 600, distance: 1200, craft: [R, 0, 0] as [number, number, number], target: [R, 1200, 0] as [number, number, number], speed: 5 }));
    const { scene, notes } = orbitScene(input({ plan: { orbit: state(), now: 0, inOrbit: true, target }, approach }));
    expect(approach).toHaveBeenCalledTimes(1);
    expect(scene.approach?.close).toBe(true);
    expect(notes).toContain("CLOSEST 1200.0 m IN 10m 00s");
    approach.mockClear();
    const out = orbitScene(input({ plan: { orbit: state(), now: 0, inOrbit: true, target: { ...target, inOrbit: false } }, approach }));
    expect(approach).not.toHaveBeenCalled();
    expect(out.notes).toContain("CLOSEST APPROACH NEEDS BOTH IN ORBIT");
  });

  it("sizes the view without the planned orbits or the craft from the list, which only FIT ALL takes in", () => {
    const plain = orbitScene(input()).scene;
    const planned = orbitScene(input({ nodes: [{ ut: 60, dv: [0, 0, 800] }] })).scene;
    expect(planned.plans).toHaveLength(1);
    expect(planned.extent).toBe(plain.extent);
    expect(planned.everything).toBeGreaterThan(plain.everything * 2);

    const relay = { id: "r", name: "Relay", type: "Relay", body: "Kerbin", situation: "Orbiting" } as OrbitSceneInput["others"][number];
    const far = { others: [relay], orbits: { r: state({ sma: 3_000_000 }) }, prefs: { centre: "", bodies: true, mine: false, craft: [] } };
    const without = orbitScene(input({ ...far, chosen: [] })).scene;
    const withRelay = orbitScene(input({ ...far, chosen: [relay] })).scene;
    expect(withRelay.items).toHaveLength(1);
    expect(withRelay.extent).toBe(without.extent);
    expect(withRelay.everything).toBeGreaterThan(3_000_000);
  });

  it("cuts the orbit where it enters the Mun's SOI, and leaves out the marks it won't reach", () => {
    const sma = (700000 + 12e6) / 2, ecc = (12e6 - 700000) / (12e6 + 700000);
    const transfer = { sma, ecc, inc: 0, lan: 0, argPe: 0, ta: 0 };
    const tApo = Math.PI * Math.sqrt(sma ** 3 / MU);
    const munMotion = 360 / (2 * Math.PI * Math.sqrt(12e6 ** 3 / MU));
    const bodies = [
      { name: "Kerbin", radius: R, orbit: null, mu: MU },
      { name: "Mun", radius: 200000, mu: 6.5138398e10, orbit: { body: "Kerbin", sma: 12e6, ecc: 0, inc: 0, lan: 0, argPe: 0, m0: 180 - munMotion * tApo, ut: 0, motion: munMotion } },
    ];
    const { scene, notes } = orbitScene(
      input({ elements: transfer, speed: Math.sqrt(MU * (2 / 700000 - 1 / sma)), bodies, plan: { orbit: stateAtUT(transfer, 0, MU, "Kerbin"), now: 0, inOrbit: true, target: undefined } }),
    );
    const far = Math.max(...scene.orbit!.map((p) => Math.hypot(...p)));
    expect(far).toBeLessThan(12e6 - 100000); // stops at the SOI, short of apoapsis
    expect(scene.marks.map((m) => m.label)).not.toContain("Ap");
    expect(scene.coast).toHaveLength(1);
    expect(scene.changes[0].label).toBe("SOI MUN");
    expect(notes).toContainEqual(expect.stringMatching(/^ENTERS MUN SOI IN /));
  });

  it("says when the ground track can't be drawn", () => {
    expect(orbitScene(input({ table: { radius: R } })).notes).toContain("NO GROUND TRACK: ROTATION UNKNOWN");
  });
});
