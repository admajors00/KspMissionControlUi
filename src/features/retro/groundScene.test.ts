import { describe, expect, it } from "vitest";
import { radiusAt } from "../../../shared/domain/orbit";
import { type GroundInput, groundScene, trailKey } from "./groundScene";
import { addRow, emptyGrid } from "./terrain";

const R = 600000;
const MU = 3.5316e12;
const DAY = 21549.425;
const speedOf = (e: { sma: number; ecc: number; ta: number }) => Math.sqrt(MU * (2 / radiusAt({ ...e, inc: 0, lan: 0, argPe: 0 }, e.ta) - 1 / e.sma));
const circular = { sma: 700000, ecc: 0, inc: 30, lan: 0, argPe: 0, ta: 0 };
const input = (o: Partial<GroundInput> = {}): GroundInput => ({
  body: "Kerbin",
  name: "Ship",
  situation: "Orbiting",
  elements: circular,
  lat: 0,
  lon: -74,
  altitude: 100000,
  speed: speedOf(circular),
  bodyRadius: R,
  rotation: DAY,
  trackOrbits: 2,
  showBiomes: false,
  predicted: {},
  markers: [],
  ...o,
});

describe("ground track scene", () => {
  it("draws the craft and two laps of track in a stable orbit, with no landing", () => {
    const { scene, notes } = groundScene(input());
    expect(scene.craft).toEqual({ lat: 0, lon: -74, label: "Ship" });
    expect(new Set(scene.track!.points.map((p) => p.lap))).toEqual(new Set([0, 1]));
    expect(scene.landing).toBeUndefined();
    expect(notes[0]).toBe("INC 30.0°");
    expect(notes[1]).toBe("0.0°N 74.0°W");
  });

  it("marks where a falling orbit comes down", () => {
    const falling = { sma: 500000, ecc: 0.4, inc: 5, lan: 0, argPe: 0, ta: 170 };
    const { scene, notes } = groundScene(input({ elements: falling, speed: speedOf(falling) }));
    expect(scene.track!.impact).toBe(true);
    expect(scene.landing).toMatchObject({ lat: scene.track!.points.at(-1)!.lat, lon: scene.track!.points.at(-1)!.lon });
    expect(scene.landing!.label).toMatch(/^LANDING T-/);
    expect(notes.find((n) => n.startsWith("LANDING"))).toMatch(/COASTING, NO DRAG\)$/);
  });

  it("prefers Telemachus' landing prediction", () => {
    const { scene, notes } = groundScene(input({ predicted: { lat: -1, lon: -70, timeToImpact: 90 } }));
    expect(scene.landing).toEqual({ lat: -1, lon: -70, label: "LANDING T-1m 30s" });
    expect(notes).toContain("LANDING 1.0°S 70.0°W IN 1m 30s (TELEMACHUS)");
  });

  it("has no track or landing on the ground", () => {
    const { scene, notes } = groundScene(input({ situation: "Landed", predicted: { lat: 1, lon: 1, timeToImpact: 5 } }));
    expect(scene.track).toBeUndefined();
    expect(scene.landing).toBeUndefined();
    expect(notes[0]).toBe("ON THE SURFACE");
  });

  it("says why there's no track", () => {
    expect(groundScene(input({ rotation: undefined })).notes).toContain("NO GROUND TRACK: ROTATION UNKNOWN");
    expect(groundScene(input({ trackOrbits: 0 })).scene.track).toBeUndefined();
    expect(groundScene(input({ elements: {} })).notes[0]).toBe("NO ORBIT SOLUTION");
  });

  it("works out the radius of a body nothing describes", () => {
    expect(groundScene(input({ bodyRadius: undefined })).scene.track).toBeDefined();
  });

  it("wants a close-up round the landing point, or round the craft on the ground, and none in orbit", () => {
    expect(groundScene(input()).closeUpAt).toBeUndefined();
    const landing = groundScene(input({ predicted: { lat: -1, lon: -70, timeToImpact: 90 } }));
    expect(landing.closeUpAt).toEqual({ lat: -1, lon: -70 });
    expect(landing.scene.closeUpTitle).toBe("LANDING AREA");
    expect(groundScene(input({ situation: "Landed" })).closeUpAt).toEqual({ lat: 0, lon: -74 });
  });

  it("shows the trail only for this craft over this body, and how much terrain has loaded", () => {
    const trail = { key: trailKey("Ship", "Kerbin"), points: [{ lat: 0, lon: -80, ut: 1 }] };
    expect(groundScene(input({ trail })).scene.trail).toHaveLength(1);
    expect(groundScene(input({ trail: { ...trail, key: trailKey("Other", "Kerbin") } })).scene.trail).toEqual([]);
    const grid = addRow(emptyGrid(true, 2, 4), [1, 2]);
    expect(groundScene(input({ grid })).notes).toContain("TERRAIN 25%");
  });
});
