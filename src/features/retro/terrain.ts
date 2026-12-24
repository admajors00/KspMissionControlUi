/**
 * A body's terrain as a coarse height grid: one sample at the centre of each 3° cell of latitude and longitude, row 0
 * at the north pole. It's read a row at a time, so a grid may be only partly filled.
 */
import { packInt16, unpackInt16 } from "../../core/lib/packed";
import type { LatLon } from "../../core/links/types";

export const TERRAIN_COLS = 120;
export const TERRAIN_ROWS = 60;

export interface HeightGrid {
  cols: number;
  rows: number;
  /** The body has a sea: heights below 0 are its floor, under water. */
  ocean: boolean;
  /** Metres above sea level, row by row; only the first `loaded` rows are filled. */
  heights: number[];
  loaded: number;
}

export const cellLat = (row: number, rows: number) => 90 - ((row + 0.5) * 180) / rows;
export const cellLon = (col: number, cols: number) => -180 + ((col + 0.5) * 360) / cols;

/** The points to sample for one row. */
export function rowPoints(row: number, cols = TERRAIN_COLS, rows = TERRAIN_ROWS): LatLon[] {
  return Array.from({ length: cols }, (_, c) => ({ lat: cellLat(row, rows), lon: cellLon(c, cols) }));
}

export function emptyGrid(ocean: boolean, cols = TERRAIN_COLS, rows = TERRAIN_ROWS): HeightGrid {
  return { cols, rows, ocean, heights: [], loaded: 0 };
}

/** The grid with one more row. Rows must come in order. */
export function addRow(g: HeightGrid, heights: readonly number[]): HeightGrid {
  if (g.loaded >= g.rows || heights.length !== g.cols) return g;
  return { ...g, heights: [...g.heights, ...heights.map((h) => (Number.isFinite(h) ? Math.round(h) : 0))], loaded: g.loaded + 1 };
}

export const isComplete = (g: HeightGrid) => g.loaded >= g.rows;

/**
 * Height of the surface at a point (metres; the sea counts as 0), smoothed between the four samples round it. Only
 * a complete grid can say; a partial one answers 0.
 */
export function surfaceHeight(g: HeightGrid, lat: number, lon: number): number {
  if (!isComplete(g)) return 0;
  const y = Math.max(0, Math.min(g.rows - 1, (90 - lat) / (180 / g.rows) - 0.5));
  const x = ((((lon + 180) / (360 / g.cols) - 0.5) % g.cols) + g.cols) % g.cols;
  const r0 = Math.floor(y), c0 = Math.floor(x);
  const r1 = Math.min(g.rows - 1, r0 + 1), c1 = (c0 + 1) % g.cols;
  const fy = y - r0, fx = x - c0;
  const at = (r: number, c: number) => {
    const h = g.heights[r * g.cols + c];
    return g.ocean ? Math.max(0, h) : h;
  };
  return (at(r0, c0) * (1 - fx) + at(r0, c1) * fx) * (1 - fy) + (at(r1, c0) * (1 - fx) + at(r1, c1) * fx) * fy;
}

/** Lowest and highest land on the loaded rows (the sea floor left out), for shading. */
export function heightRange(g: HeightGrid): { min: number; max: number } {
  let min = Infinity, max = -Infinity;
  for (const h of g.heights) {
    if (g.ocean && h < 0) continue;
    if (h < min) min = h;
    if (h > max) max = h;
  }
  return Number.isFinite(min) ? { min, max: Math.max(max, min + 1) } : { min: 0, max: 1 };
}

/**
 * Height at a point from a smooth curve through the samples round it (Catmull-Rom), not straight lines between them,
 * so that hill shading has no seams along the cell edges. The sea floor counts as it is (for colouring, not landing).
 * Only the loaded rows are used.
 */
export function smoothHeight(g: HeightGrid, lat: number, lon: number): number {
  if (!g.loaded) return 0;
  const y = (90 - lat) / (180 / g.rows) - 0.5;
  const x = (lon + 180) / (360 / g.cols) - 0.5;
  const r0 = Math.floor(y), c0 = Math.floor(x);
  const at = (r: number, c: number) => g.heights[Math.max(0, Math.min(g.loaded - 1, r)) * g.cols + (((c % g.cols) + g.cols) % g.cols)];
  const curve = (p0: number, p1: number, p2: number, p3: number, t: number) =>
    p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  const row = (r: number) => curve(at(r, c0 - 1), at(r, c0), at(r, c0 + 1), at(r, c0 + 2), x - c0);
  return curve(row(r0 - 1), row(r0), row(r0 + 1), row(r0 + 2), y - r0);
}

/** A grid read back from storage, or null if it isn't a complete one of the expected size. */
/** A complete grid as it's saved: the heights packed to whole metres (see core/lib/packed.ts). */
export function savedHeightGrid(g: HeightGrid): unknown {
  return { cols: g.cols, rows: g.rows, ocean: g.ocean, heights: packInt16(g.heights) };
}

/** A saved grid, packed or (as saved before) a plain list; null when it isn't a complete grid of this size. */
export function parseHeightGrid(raw: unknown): HeightGrid | null {
  const v = raw as { cols?: unknown; rows?: unknown; ocean?: unknown; heights?: unknown } | null;
  if (!v || v.cols !== TERRAIN_COLS || v.rows !== TERRAIN_ROWS || typeof v.ocean !== "boolean") return null;
  const n = TERRAIN_COLS * TERRAIN_ROWS;
  const heights = typeof v.heights === "string" ? unpackInt16(v.heights, n) : Array.isArray(v.heights) ? (v.heights as unknown[]) : null;
  if (!heights || heights.length !== n || !heights.every((h) => typeof h === "number" && Number.isFinite(h))) return null;
  return { cols: TERRAIN_COLS, rows: TERRAIN_ROWS, ocean: v.ocean, heights: heights as number[], loaded: TERRAIN_ROWS };
}
