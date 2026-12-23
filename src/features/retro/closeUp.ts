/**
 * A close-up of the ground round one point (the landing point, or the craft on the surface): a small square of
 * terrain sampled finely, where the whole-body grid only has a sample every 3°. Pure.
 */
import { wrap180 } from "../../../shared/domain/orbit";
import type { LatLon } from "../../core/links/types";
import type { Area } from "./relief";

/** Degrees across the square, and samples along each side (0.15° apart: 1.6 km on Kerbin). */
export const CLOSE_SPAN = 6;
export const CLOSE_SAMPLES = 40;

export interface CloseUp {
  /** Which body (and size) it belongs to: the TerrainMaps key. */
  key: string;
  centre: LatLon;
  span: number;
  samples: number;
  /** Metres, row by row from the north; only the first `loaded` rows are filled. */
  heights: number[];
  loaded: number;
}

export function emptyCloseUp(key: string, centre: LatLon, span = CLOSE_SPAN, samples = CLOSE_SAMPLES): CloseUp {
  // kept clear of the poles, where a square of longitude is a sliver
  const lat = Math.max(-90 + span, Math.min(90 - span, centre.lat));
  return { key, centre: { lat, lon: wrap180(centre.lon) }, span, samples, heights: [], loaded: 0 };
}

/** The square, west to east without wrapping (it may run past ±180). */
export function closeUpArea(c: CloseUp): Area {
  const half = c.span / 2;
  return { north: c.centre.lat + half, south: c.centre.lat - half, west: c.centre.lon - half, east: c.centre.lon + half };
}

/** The points to read for one row, longitudes wrapped for the game. */
export function closeUpRow(c: CloseUp, row: number): LatLon[] {
  const a = closeUpArea(c), step = c.span / c.samples;
  return Array.from({ length: c.samples }, (_, i) => ({ lat: a.north - (row + 0.5) * step, lon: wrap180(a.west + (i + 0.5) * step) }));
}

export function addCloseUpRow(c: CloseUp, heights: readonly number[]): CloseUp {
  if (c.loaded >= c.samples || heights.length !== c.samples) return c;
  return { ...c, heights: [...c.heights, ...heights.map((h) => (Number.isFinite(h) ? Math.round(h) : 0))], loaded: c.loaded + 1 };
}

/** Height at a point inside the square (straight lines between samples); undefined outside it or before it's read. */
export function closeUpHeight(c: CloseUp, lat: number, lon: number): number | undefined {
  if (c.loaded < c.samples) return undefined;
  const a = closeUpArea(c), step = c.span / c.samples;
  const dLon = wrap180(lon - c.centre.lon);
  const x = (dLon + c.span / 2) / step - 0.5, y = (a.north - lat) / step - 0.5;
  if (x < -0.5 || y < -0.5 || x > c.samples - 0.5 || y > c.samples - 0.5) return undefined;
  const cx = Math.max(0, Math.min(c.samples - 1, x)), cy = Math.max(0, Math.min(c.samples - 1, y));
  const x0 = Math.min(c.samples - 2, Math.floor(cx)), y0 = Math.min(c.samples - 2, Math.floor(cy));
  const fx = cx - x0, fy = cy - y0;
  const h = (r: number, col: number) => c.heights[r * c.samples + col];
  return (h(y0, x0) * (1 - fx) + h(y0, x0 + 1) * fx) * (1 - fy) + (h(y0 + 1, x0) * (1 - fx) + h(y0 + 1, x0 + 1) * fx) * fy;
}

/** The square no longer suits: another body, or the point has moved a quarter of the way to its edge. */
export function closeUpStale(c: CloseUp | undefined, key: string, centre: LatLon): boolean {
  if (!c || c.key !== key) return true;
  return Math.abs(centre.lat - c.centre.lat) > c.span / 4 || Math.abs(wrap180(centre.lon - c.centre.lon)) > c.span / 4;
}
