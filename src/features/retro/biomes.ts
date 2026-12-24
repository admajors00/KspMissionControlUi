/**
 * A body's biomes on the same 3° grid as its terrain (see terrain.ts): each cell holds an index into `names`, so a
 * grid of 7,200 cells stores each biome's name once. Read a row at a time, like the heights.
 */
import { packUint8, unpackUint8 } from "../../core/lib/packed";
import type { Rgb } from "./relief";
import { TERRAIN_COLS, TERRAIN_ROWS } from "./terrain";

export interface BiomeGrid {
  cols: number;
  rows: number;
  names: string[];
  /** Index into `names` per cell, row by row from the north; only the first `loaded` rows are filled. */
  cells: number[];
  loaded: number;
}

export const emptyBiomes = (cols = TERRAIN_COLS, rows = TERRAIN_ROWS): BiomeGrid => ({ cols, rows, names: [], cells: [], loaded: 0 });

export function addBiomeRow(g: BiomeGrid, row: readonly string[]): BiomeGrid {
  if (g.loaded >= g.rows || row.length !== g.cols) return g;
  const names = [...g.names];
  const cells = row.map((n) => {
    const name = typeof n === "string" && n ? n : "?";
    const i = names.indexOf(name);
    return i >= 0 ? i : names.push(name) - 1;
  });
  return { ...g, names, cells: [...g.cells, ...cells], loaded: g.loaded + 1 };
}

/** The biome of the cell a point is in; undefined where nothing is loaded yet. */
export function biomeAt(g: BiomeGrid, lat: number, lon: number): string | undefined {
  const r = Math.max(0, Math.min(g.rows - 1, Math.floor(((90 - lat) / 180) * g.rows)));
  const c = ((Math.floor(((lon + 180) / 360) * g.cols) % g.cols) + g.cols) % g.cols;
  return r < g.loaded ? g.names[g.cells[r * g.cols + c]] : undefined;
}

/** A steady colour per biome name, the same on every body and in every browser. */
export function biomeColor(name: string): Rgb {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 3600;
  const hue = (h / 10) % 360, s = 0.55, l = 0.55;
  const k = (n: number) => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return [f(0), f(8), f(4)];
}

/** A biome grid read back from storage, or null unless it is complete and of the expected size. */
/** A complete grid as it's saved: one byte per cell (a body has far fewer than 256 biomes). */
export function savedBiomeGrid(b: BiomeGrid): unknown {
  return { cols: b.cols, rows: b.rows, names: b.names, cells: b.names.length <= 256 ? packUint8(b.cells) : b.cells };
}

/** A saved grid, packed or (as saved before) a plain list; null when it isn't a complete grid of this size. */
export function parseBiomeGrid(raw: unknown): BiomeGrid | null {
  const v = raw as { cols?: unknown; rows?: unknown; names?: unknown; cells?: unknown } | null;
  if (!v || v.cols !== TERRAIN_COLS || v.rows !== TERRAIN_ROWS || !Array.isArray(v.names)) return null;
  const n = TERRAIN_COLS * TERRAIN_ROWS;
  const names = v.names as unknown[];
  const cells = typeof v.cells === "string" ? unpackUint8(v.cells, n) : Array.isArray(v.cells) ? (v.cells as unknown[]) : null;
  if (!names.every((x) => typeof x === "string") || !cells || cells.length !== n) return null;
  if (!cells.every((c) => Number.isInteger(c) && (c as number) >= 0 && (c as number) < names.length)) return null;
  return { cols: TERRAIN_COLS, rows: TERRAIN_ROWS, names: names as string[], cells: cells as number[], loaded: TERRAIN_ROWS };
}
