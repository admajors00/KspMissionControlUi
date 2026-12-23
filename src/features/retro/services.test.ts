import { describe, expect, it } from "vitest";
import { memoryStorage } from "../../core/lib/storage";
import type { CraftDirectory, CraftInfo, OrbitDirectory, SurfaceDirectory } from "../../core/links/types";
import { SurfaceTracker } from "./SurfaceTracker";
import { TerrainMaps } from "./TerrainMaps";
import { TERRAIN_COLS, TERRAIN_ROWS } from "./terrain";

/** A surface link with flat terrain at 100 m, counting the rows asked for. */
function fakeSurface(over: Partial<SurfaceDirectory> = {}) {
  const asked = { rows: 0 };
  const dir: SurfaceDirectory = {
    craftPositions: async (ids) => Object.fromEntries(ids.map((id) => [id, { lat: 1, lon: 2, altitude: 70, body: "Kerbin" }])),
    terrain: async (_body, points) => {
      asked.rows++;
      return points.map(() => 100);
    },
    hasOcean: async () => true,
    waypoints: async () => [{ name: "Alpha", body: "Kerbin", lat: 3, lon: 4 }],
    ...over,
  };
  return { dir, asked };
}
/** Every promise chain started so far has run (they're all microtasks; this waits for a macrotask). */
const settle = () => new Promise((r) => setTimeout(r, 0));

describe("terrain maps", () => {
  it("loads a body's grid row by row and keeps it in this browser", async () => {
    const { dir, asked } = fakeSurface();
    const storage = memoryStorage();
    const maps = new TerrainMaps({ surface: () => dir }, storage);
    maps.want("Kerbin");
    maps.want("Kerbin"); // already loading: no second load
    await settle();
    expect(maps.grid("Kerbin")).toMatchObject({ loaded: TERRAIN_ROWS, ocean: true });
    expect(asked.rows).toBe(TERRAIN_ROWS);
    expect(storage.get("mc.terrain.Kerbin")).not.toBeNull();

    const again = new TerrainMaps({ surface: () => null }, storage); // another page, no link: read from storage
    again.want("Kerbin");
    expect(again.grid("Kerbin")?.heights).toHaveLength(TERRAIN_COLS * TERRAIN_ROWS);
  });

  it("stops when the link changes, and carries on when asked again", async () => {
    const { dir } = fakeSurface();
    let current: SurfaceDirectory | null = dir;
    let rows = 0;
    const flaky: SurfaceDirectory = {
      ...dir,
      terrain: async (b, p) => {
        if (++rows === 5) current = null; // the link drops during the 5th row
        return dir.terrain(b, p);
      },
    };
    current = flaky;
    const maps = new TerrainMaps({ surface: () => current }, memoryStorage());
    maps.want("Kerbin");
    await settle();
    expect(maps.grid("Kerbin")?.loaded).toBe(4);
    current = flaky;
    maps.want("Kerbin");
    await settle();
    expect(maps.grid("Kerbin")?.loaded).toBe(TERRAIN_ROWS);
  });

  it("does nothing without a link, and tries again after a failure", async () => {
    const maps = new TerrainMaps({ surface: () => null }, memoryStorage());
    maps.want("Kerbin");
    expect(maps.grid("Kerbin")).toBeUndefined();
    const { dir } = fakeSurface({ hasOcean: async () => Promise.reject(new Error("no body")) });
    const failing = new TerrainMaps({ surface: () => dir }, memoryStorage());
    failing.want("Kerbin");
    await settle();
    expect(failing.grid("Kerbin")).toBeUndefined();
  });
});

describe("surface tracker", () => {
  const list = [{ id: "r", name: "Rover", body: "Kerbin", situation: "Landed" }] as CraftInfo[];
  const craftDir = { listCraft: async () => list } as CraftDirectory;
  const orbits = { listBodies: async () => [{ name: "Kerbin", radius: 600000, rotation: 21549, orbit: null }] } as OrbitDirectory;

  it("reads the craft, waypoints, bodies and the watched craft's positions", async () => {
    const { dir } = fakeSurface();
    const tracker = new SurfaceTracker({ surface: () => dir, craftDirectory: () => craftDir, orbits: () => orbits });
    const stop = tracker.watch(["r", "gone"]); // reads straight away
    await settle();
    const s = tracker.store.getState();
    expect(s.craft).toEqual(list);
    expect(s.waypoints).toHaveLength(1);
    expect(s.bodies[0].name).toBe("Kerbin");
    expect(Object.keys(s.positions)).toEqual(["r"]);
    stop();
  });

  it("forgets everything when the link changes", async () => {
    let dir: SurfaceDirectory | null = fakeSurface().dir;
    const tracker = new SurfaceTracker({ surface: () => dir, craftDirectory: () => craftDir, orbits: () => orbits });
    await tracker.read();
    expect(tracker.store.getState().craft).toHaveLength(1);
    dir = null;
    await tracker.read();
    expect(tracker.store.getState()).toEqual({ craft: [], positions: {}, waypoints: [], bodies: [] });
  });

  it("keeps what it had when a read fails", async () => {
    const { dir } = fakeSurface();
    let fail = false;
    const flaky: SurfaceDirectory = { ...dir, craftPositions: (ids) => (fail ? Promise.reject(new Error("dropped")) : dir.craftPositions(ids)) };
    const tracker = new SurfaceTracker({ surface: () => flaky, craftDirectory: () => craftDir, orbits: () => orbits });
    const stop = tracker.watch(["r"]);
    await settle();
    fail = true;
    await tracker.read();
    expect(Object.keys(tracker.store.getState().positions)).toEqual(["r"]);
    stop();
  });
});
