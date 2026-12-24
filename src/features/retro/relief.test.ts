import { describe, expect, it } from "vitest";
import { addBiomeRow, biomeAt, biomeColor, emptyBiomes, parseBiomeGrid, savedBiomeGrid } from "./biomes";
import { addCloseUpRow, closeUpArea, closeUpHeight, closeUpRow, closeUpStale, emptyCloseUp } from "./closeUp";
import { WHOLE_BODY, groundColor, heightField, hillShade, reliefPixels } from "./relief";

describe("relief", () => {
  const area = { north: 10, south: -10, west: -10, east: 10 };

  it("samples pixel centres, north row first", () => {
    const f = heightField((lat, lon) => lat * 1000 + lon, area, 4, 2);
    expect([...f]).toEqual([5000 - 7.5, 5000 - 2.5, 5000 + 2.5, 5000 + 7.5, -5000 - 7.5, -5000 - 2.5, -5000 + 2.5, -5000 + 7.5]);
  });

  it("lights slopes facing the north-west and darkens those facing away", () => {
    const flat = hillShade(new Float32Array(9).fill(100), 3, 3, area, 100);
    expect(flat[4]).toBeCloseTo(Math.SQRT1_2, 6);
    // gently rising to the east: facing west, toward the light
    const east = hillShade(Float32Array.from([0, 5, 10, 0, 5, 10, 0, 5, 10]), 3, 3, area, 100);
    // rising to the west: facing east, away from it
    const west = hillShade(Float32Array.from([10, 5, 0, 10, 5, 0, 10, 5, 0]), 3, 3, area, 100);
    expect(east[4]).toBeGreaterThan(flat[4]);
    expect(west[4]).toBeLessThan(flat[4]);
  });

  it("wraps round the seam on the whole body", () => {
    const f = Float32Array.from([0, 0, 0, 900]);
    const wrapped = hillShade(f, 4, 1, WHOLE_BODY, 100, 24, true);
    const clamped = hillShade(f, 4, 1, WHOLE_BODY, 100, 24, false);
    expect(wrapped[0]).not.toBeCloseTo(clamped[0], 3); // the first pixel's west neighbour is the last
  });

  it("colours sea by depth and land by height", () => {
    const range = { min: 0, max: 5000 };
    const shallow = groundColor(-10, true, range), deep = groundColor(-3000, true, range);
    expect(shallow[2]).toBeGreaterThan(deep[2]);
    const low = groundColor(0, true, range), peak = groundColor(5000, true, range);
    expect(low[1]).toBeGreaterThan(low[0]); // green
    expect(peak.every((v) => v > 220)).toBe(true); // snow
    const barren = groundColor(2500, false, range);
    expect(Math.max(...barren) - Math.min(...barren)).toBeLessThan(20); // grey
    expect(groundColor(-500, false, { min: -500, max: 500 })).toEqual(groundColor(-500, false, { min: -500, max: 500 }));
  });

  it("fills opaque pixels, the sea unlit", () => {
    const px = reliefPixels(Float32Array.from([-100, 100]), Float32Array.from([0, 0]), true, { min: 0, max: 1000 });
    expect(px[3]).toBe(255);
    expect([...px.slice(0, 3)]).toEqual(groundColor(-100, true, { min: 0, max: 1000 }).map((v) => Math.round(v)));
    expect(px[5]).toBeLessThan(groundColor(100, true, { min: 0, max: 1000 })[1]); // in shadow
  });
});

describe("biomes", () => {
  it("stores each name once and finds a point's cell", () => {
    let g = emptyBiomes(4, 2);
    g = addBiomeRow(g, ["Ice", "Ice", "Water", "Ice"]);
    g = addBiomeRow(g, ["Water", "Shores", "Water", ""]);
    expect(g.names).toEqual(["Ice", "Water", "Shores", "?"]);
    expect(biomeAt(g, 45, -170)).toBe("Ice");
    expect(biomeAt(g, -45, -60)).toBe("Shores");
    expect(biomeAt(g, -45, 180)).toBe("Water"); // 180 is the first column again
    expect(biomeAt(emptyBiomes(4, 2), 0, 0)).toBeUndefined();
    expect(addBiomeRow(g, ["x"])).toBe(g);
  });
  it("gives each name a steady colour", () => {
    expect(biomeColor("Highlands")).toEqual(biomeColor("Highlands"));
    expect(biomeColor("Highlands")).not.toEqual(biomeColor("Lowlands"));
    expect(biomeColor("Shores").every((v) => v >= 0 && v <= 255)).toBe(true);
  });
  it("reads back only a complete grid", () => {
    let g = emptyBiomes();
    for (let r = 0; r < g.rows; r++) g = addBiomeRow(g, Array.from({ length: g.cols }, (_, c) => (c % 2 ? "A" : "B")));
    const saved = JSON.parse(JSON.stringify({ cols: g.cols, rows: g.rows, names: g.names, cells: g.cells }));
    expect(parseBiomeGrid(saved)).toEqual(g);
    expect(parseBiomeGrid({ ...saved, cells: [...saved.cells.slice(1), 9] })).toBeNull();
    expect(parseBiomeGrid({ ...saved, names: [1, 2] })).toBeNull();
    expect(parseBiomeGrid(undefined)).toBeNull();
    const packed = JSON.parse(JSON.stringify(savedBiomeGrid(g)));
    expect(typeof packed.cells).toBe("string");
    expect(parseBiomeGrid(packed)).toEqual(g);
  });
});

describe("close-up", () => {
  const full = (centre: { lat: number; lon: number }, h: (lat: number, lon: number) => number) => {
    let c = emptyCloseUp("Kerbin@600000", centre, 6, 4);
    for (let r = 0; r < 4; r++) c = addCloseUpRow(c, closeUpRow(c, r).map((p) => h(p.lat, p.lon)));
    return c;
  };

  it("samples a square round its centre, wrapping longitudes for the game", () => {
    const c = emptyCloseUp("k", { lat: 0, lon: 179 }, 6, 4);
    expect(closeUpArea(c)).toEqual({ north: 3, south: -3, west: 176, east: 182 });
    expect(closeUpRow(c, 0).map((p) => p.lon)).toEqual([176.75, 178.25, 179.75, -178.75]);
    expect(closeUpRow(c, 0)[0].lat).toBe(2.25);
    expect(emptyCloseUp("k", { lat: 89, lon: 0 }).centre.lat).toBeLessThanOrEqual(84); // kept off the pole
  });

  it("gives heights inside the square only, once it's read", () => {
    const c = full({ lat: 0, lon: 179 }, (lat) => 1000 + lat * 100);
    expect(closeUpHeight(c, 0.75, 179)).toBeCloseTo(1075, 6);
    expect(closeUpHeight(c, 0, -179.5)).toBeCloseTo(1000, 6); // across the seam
    expect(closeUpHeight(c, 10, 179)).toBeUndefined();
    expect(closeUpHeight(emptyCloseUp("k", { lat: 0, lon: 0 }), 0, 0)).toBeUndefined();
  });

  it("is read again for another body or once the point has moved a quarter of the way out", () => {
    const c = full({ lat: 0, lon: 0 }, () => 0);
    expect(closeUpStale(undefined, "Kerbin@600000", { lat: 0, lon: 0 })).toBe(true);
    expect(closeUpStale(c, "Kerbin@600000", { lat: 1, lon: -1 })).toBe(false);
    expect(closeUpStale(c, "Kerbin@600000", { lat: 2, lon: 0 })).toBe(true);
    expect(closeUpStale(c, "Mun@200000", { lat: 0, lon: 0 })).toBe(true);
  });
});
