import { describe, expect, it } from "vitest";
import { addRow, cellLat, cellLon, emptyGrid, heightRange, isComplete, parseHeightGrid, rowPoints, savedHeightGrid, smoothHeight, surfaceHeight } from "./terrain";

/** A complete small grid whose heights come from a function of the cell. */
const gridOf = (cols: number, rows: number, ocean: boolean, h: (r: number, c: number) => number) => {
  let g = emptyGrid(ocean, cols, rows);
  for (let r = 0; r < rows; r++) g = addRow(g, Array.from({ length: cols }, (_, c) => h(r, c)));
  return g;
};

describe("height grid", () => {
  it("samples the centre of each cell, north row first", () => {
    expect(cellLat(0, 60)).toBe(88.5);
    expect(cellLat(59, 60)).toBe(-88.5);
    expect(cellLon(0, 120)).toBe(-178.5);
    const row = rowPoints(10);
    expect(row).toHaveLength(120);
    expect(row[0]).toEqual({ lat: cellLat(10, 60), lon: -178.5 });
  });

  it("fills a row at a time, and ignores a row of the wrong size", () => {
    let g = emptyGrid(false, 4, 2);
    g = addRow(g, [1, 2, 3, NaN]);
    expect(g).toMatchObject({ loaded: 1, heights: [1, 2, 3, 0] });
    expect(addRow(g, [1])).toBe(g);
    g = addRow(g, [5, 6, 7, 8]);
    expect(isComplete(g)).toBe(true);
    expect(addRow(g, [1, 2, 3, 4])).toBe(g);
  });

  it("smooths between samples and wraps round the 180° meridian", () => {
    const g = gridOf(4, 2, false, (_r, c) => c * 100); // cells centred on -135, -45, 45, 135
    expect(surfaceHeight(g, 0, -45)).toBeCloseTo(100, 6);
    expect(surfaceHeight(g, 0, 0)).toBeCloseTo(150, 6);
    expect(surfaceHeight(g, 0, 180)).toBeCloseTo(150, 6); // halfway between 135 (300) and -135 (0)
    expect(surfaceHeight(g, 0, -180)).toBeCloseTo(150, 6);
    expect(surfaceHeight(g, 90, 45)).toBeCloseTo(200, 6); // beyond the last row it holds the edge
  });

  it("counts the sea as level, and says nothing until the grid is complete", () => {
    const sea = gridOf(2, 2, true, () => -500);
    expect(surfaceHeight(sea, 10, 10)).toBe(0);
    expect(surfaceHeight(gridOf(2, 2, false, () => -500), 10, 10)).toBe(-500);
    expect(surfaceHeight(addRow(emptyGrid(false, 2, 2), [900, 900]), 45, 0)).toBe(0);
  });

  it("finds the land's range, the sea floor left out", () => {
    const g = gridOf(2, 2, true, (r, c) => [-2000, 100, 300, 900][r * 2 + c]);
    expect(heightRange(g)).toEqual({ min: 100, max: 900 });
    expect(heightRange(gridOf(2, 2, true, () => -5))).toEqual({ min: 0, max: 1 });
  });

  it("passes smoothly through the samples, round the seam too", () => {
    const g = gridOf(8, 4, false, (r, c) => r * 100 + c * 10);
    expect(smoothHeight(g, cellLat(1, 4), cellLon(3, 8))).toBeCloseTo(130, 6);
    // halfway between two samples on a straight slope it's halfway between them
    expect(smoothHeight(g, cellLat(1, 4), (cellLon(3, 8) + cellLon(4, 8)) / 2)).toBeCloseTo(135, 6);
    expect(Number.isFinite(smoothHeight(g, 0, 180))).toBe(true);
    expect(smoothHeight(emptyGrid(false), 0, 0)).toBe(0);
  });

  it("reads back only a complete grid of the expected size", () => {
    const g = gridOf(120, 60, true, (r, c) => r + c);
    const saved = JSON.parse(JSON.stringify({ cols: g.cols, rows: g.rows, ocean: g.ocean, heights: g.heights }));
    expect(parseHeightGrid(saved)).toEqual(g);
    expect(parseHeightGrid(null)).toBeNull();
    expect(parseHeightGrid({ ...saved, heights: saved.heights.slice(1) })).toBeNull();
    expect(parseHeightGrid({ ...saved, cols: 60 })).toBeNull();
    expect(parseHeightGrid({ ...saved, heights: [...saved.heights.slice(1), "x"] })).toBeNull();
  });

  it("saves a grid packed to whole metres, and reads it back", () => {
    const g = gridOf(120, 60, true, (r, c) => r * 10.4 - c);
    const saved = JSON.parse(JSON.stringify(savedHeightGrid(g)));
    expect(typeof saved.heights).toBe("string");
    expect(parseHeightGrid(saved)).toEqual({ ...g, heights: g.heights.map((h) => Math.round(h) + 0) });
    expect(parseHeightGrid({ ...saved, heights: "AAAA" })).toBeNull();
  });
});
