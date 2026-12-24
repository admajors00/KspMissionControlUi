import { describe, expect, it } from "vitest";
import { memoryStorage } from "../../core/lib/storage";
import type { CraftDirectory, CraftInfo, OrbitDirectory, SurfaceDirectory } from "../../core/links/types";
import { SurfaceTracker } from "./SurfaceTracker";
import { CLOSE_SAMPLES, closeUpHeight } from "./closeUp";
import { TerrainMaps, terrainKey } from "./TerrainMaps";
import { TERRAIN_COLS, TERRAIN_ROWS } from "./terrain";

/** A surface link with flat terrain at 100 m and grassland everywhere, counting the rows asked for. */
function fakeSurface(over: Partial<SurfaceDirectory> = {}) {
  const asked = { rows: 0, biomeRows: 0 };
  const dir: SurfaceDirectory = {
    craftPositions: async (ids) => Object.fromEntries(ids.map((id) => [id, { lat: 1, lon: 2, altitude: 70, body: "Kerbin" }])),
    terrain: async (_body, points) => {
      asked.rows++;
      return points.map(() => 100);
    },
    biomes: async (_body, points) => {
      asked.biomeRows++;
      return points.map(() => "Grasslands");
    },
    hasOcean: async () => true,
    waypoints: async () => [{ name: "Alpha", body: "Kerbin", lat: 3, lon: 4 }],
    launchSites: async () => [{ name: "KSC", body: "Kerbin", lat: 0, lon: -74 }],
    ...over,
  };
  return { dir, asked };
}
/** Every promise chain started so far has run (they're all microtasks; this waits for a macrotask). */
const settle = () => new Promise((r) => setTimeout(r, 0));
const R = 600000;
const KEY = terrainKey("Kerbin", R);

describe("terrain maps", () => {
  it("loads a body's heights then biomes row by row, and keeps them in this browser", async () => {
    const { dir, asked } = fakeSurface();
    const storage = memoryStorage();
    const maps = new TerrainMaps({ surface: () => dir }, storage);
    maps.want("Kerbin", R);
    maps.want("Kerbin", R); // already loading: no second load
    await settle();
    const s = maps.store.getState();
    expect(s.heights[KEY]).toMatchObject({ loaded: TERRAIN_ROWS, ocean: true });
    expect(s.biomes[KEY]).toMatchObject({ loaded: TERRAIN_ROWS, names: ["Grasslands"] });
    expect(asked).toEqual({ rows: TERRAIN_ROWS, biomeRows: TERRAIN_ROWS });
    expect(storage.get(`mc.terrain.${KEY}`)).not.toBeNull();
    expect(storage.get(`mc.biomes.${KEY}`)).not.toBeNull();

    const again = new TerrainMaps({ surface: () => null }, storage); // another page, no link: read from storage
    again.want("Kerbin", R);
    expect(again.store.getState().heights[KEY]?.heights).toHaveLength(TERRAIN_COLS * TERRAIN_ROWS);
    expect(again.store.getState().biomes[KEY]?.loaded).toBe(TERRAIN_ROWS);
  });

  it("keeps a planet pack's body of the same name apart", async () => {
    const storage = memoryStorage();
    const maps = new TerrainMaps({ surface: () => fakeSurface().dir }, storage);
    maps.want("Kerbin", R);
    await settle();
    const rss = new TerrainMaps({ surface: () => null }, storage);
    rss.want("Kerbin", 6371000);
    expect(rss.store.getState().heights).toEqual({});
  });

  it("shows a loading body every few rows, not after each one (the map redraws its picture each time)", async () => {
    const { dir } = fakeSurface();
    const maps = new TerrainMaps({ surface: () => dir }, memoryStorage());
    let shown = 0;
    maps.store.subscribe((s, prev) => void (s.heights !== prev.heights && shown++));
    maps.want("Kerbin", R);
    await settle();
    expect(maps.store.getState().heights[KEY]?.loaded).toBe(TERRAIN_ROWS);
    expect(shown).toBe(TERRAIN_ROWS / 6);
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
    maps.want("Kerbin", R);
    await settle();
    expect(maps.store.getState().heights[KEY]?.loaded).toBe(4);
    current = flaky;
    maps.want("Kerbin", R);
    await settle();
    expect(maps.store.getState().heights[KEY]?.loaded).toBe(TERRAIN_ROWS);
  });

  it("does nothing without a link, and tries again after a failure", async () => {
    const maps = new TerrainMaps({ surface: () => null }, memoryStorage());
    maps.want("Kerbin", R);
    expect(maps.store.getState().heights).toEqual({});
    const { dir } = fakeSurface({ hasOcean: async () => Promise.reject(new Error("no body")) });
    const failing = new TerrainMaps({ surface: () => dir }, memoryStorage());
    failing.want("Kerbin", R);
    await settle();
    expect(failing.store.getState().heights).toEqual({});
  });

  it("reads a close-up round a point, and again only once the point has moved well off", async () => {
    const { dir, asked } = fakeSurface();
    const maps = new TerrainMaps({ surface: () => dir }, memoryStorage());
    maps.closeUpAt("Kerbin", R, { lat: 1, lon: 2 });
    await settle();
    const c = maps.store.getState().closeUp!;
    expect(c).toMatchObject({ key: KEY, loaded: CLOSE_SAMPLES, centre: { lat: 1, lon: 2 } });
    expect(closeUpHeight(c, 1, 2)).toBe(100);
    maps.closeUpAt("Kerbin", R, { lat: 1.5, lon: 2.5 }); // still well inside
    await settle();
    expect(asked.rows).toBe(CLOSE_SAMPLES);
    maps.closeUpAt("Kerbin", R, { lat: 4, lon: 2 });
    await settle();
    expect(maps.store.getState().closeUp?.centre.lat).toBe(4);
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
    expect(tracker.store.getState()).toEqual({ craft: [], positions: {}, waypoints: [], sites: null, bodies: [] });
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
