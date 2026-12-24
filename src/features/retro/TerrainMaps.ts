import { createStore } from "zustand/vanilla";
import { defineService } from "../../app/services";
import { type KeyValueStore, readJson, writeJson } from "../../core/lib/storage";
import type { LatLon, SurfaceDirectory } from "../../core/links/types";
import type { GameSession } from "../../core/services/GameSession";
import { type BiomeGrid, addBiomeRow, emptyBiomes, parseBiomeGrid } from "./biomes";
import { type CloseUp, addCloseUpRow, closeUpRow, closeUpStale, emptyCloseUp } from "./closeUp";
import { type HeightGrid, addRow, emptyGrid, isComplete, parseHeightGrid, rowPoints } from "./terrain";

/**
 * Which body a map belongs to: its name and radius, so that a planet pack's "Kerbin" (or a body renamed later) never
 * shows a map saved for another one of the same name.
 */
/**
 * How many rows to read before showing them: the map rebuilds its whole terrain picture each time (about 75 ms), so
 * showing every one of the 60 rows made the page stutter while a body loaded.
 */
const SHOW_EVERY_ROWS = 6;
const showNow = (loaded: number, rows: number) => loaded % SHOW_EVERY_ROWS === 0 || loaded >= rows;

export const terrainKey = (body: string, radius: number) => `${body}@${Math.round(radius)}`;

export interface TerrainState {
  heights: Record<string, HeightGrid>;
  biomes: Record<string, BiomeGrid>;
  closeUp?: CloseUp;
}

/**
 * The bodies' terrain and biomes, read through the surface link a row at a time (so a map fills in as they come) and
 * kept in this browser once complete, so each body is read only once; and a close-up of the ground round one point.
 * A read stops if the link changes, and carries on from where it was when asked again.
 */
export class TerrainMaps {
  readonly store = createStore<TerrainState>(() => ({ heights: {}, biomes: {} }));
  private readonly loading = new Set<string>();
  private closeUpToken = 0;

  constructor(
    private readonly session: Pick<GameSession, "surface">,
    private readonly storage: KeyValueStore,
  ) {}

  /** Have this body's maps loaded (if they aren't already, and a link can). Safe to call often. */
  want(body: string, radius: number): void {
    const key = terrainKey(body, radius);
    if (!body || this.loading.has(key)) return;
    const s = this.store.getState();
    if (!s.heights[key]) this.restore(key);
    const { heights, biomes } = this.store.getState();
    const b = biomes[key];
    if (heights[key] && isComplete(heights[key]) && b && b.loaded >= b.rows) return;
    const dir = this.session.surface();
    if (!dir) return;
    this.loading.add(key);
    void this.load(body, key, dir).finally(() => this.loading.delete(key));
  }

  /** Read the ground round `centre` closely, unless the close-up already there still covers it. */
  closeUpAt(body: string, radius: number, centre: LatLon): void {
    const key = terrainKey(body, radius);
    if (!closeUpStale(this.store.getState().closeUp, key, centre)) return;
    const dir = this.session.surface();
    if (!dir) return;
    const token = ++this.closeUpToken;
    let c = emptyCloseUp(key, centre);
    this.store.setState({ closeUp: c });
    void (async () => {
      try {
        while (c.loaded < c.samples) {
          const heights = await dir.terrain(body, closeUpRow(c, c.loaded));
          if (token !== this.closeUpToken || this.session.surface() !== dir) return; // a newer one, or another link
          c = addCloseUpRow(c, heights);
          this.store.setState({ closeUp: c });
        }
      } catch {
        if (token === this.closeUpToken) this.store.setState({ closeUp: undefined }); // try again when asked
      }
    })();
  }

  private restore(key: string) {
    const heights = readJson(this.storage, `mc.terrain.${key}`, parseHeightGrid);
    const biomes = readJson(this.storage, `mc.biomes.${key}`, parseBiomeGrid);
    if (heights) this.store.setState((s) => ({ heights: { ...s.heights, [key]: heights } }));
    if (biomes) this.store.setState((s) => ({ biomes: { ...s.biomes, [key]: biomes } }));
  }

  private async load(body: string, key: string, dir: SurfaceDirectory): Promise<void> {
    const same = () => this.session.surface() === dir; // another connection may be another game
    try {
      let g = this.store.getState().heights[key] ?? emptyGrid(await dir.hasOcean(body));
      const showHeights = (shown: HeightGrid) => this.store.setState((s) => ({ heights: { ...s.heights, [key]: shown } }));
      while (!isComplete(g)) {
        const row = await dir.terrain(body, rowPoints(g.loaded, g.cols, g.rows));
        if (!same()) return showHeights(g); // keep the rows read so far, to carry on from
        g = addRow(g, row);
        if (showNow(g.loaded, g.rows)) showHeights(g);
      }
      writeJson(this.storage, `mc.terrain.${key}`, { cols: g.cols, rows: g.rows, ocean: g.ocean, heights: g.heights });

      let b = this.store.getState().biomes[key] ?? emptyBiomes();
      const showBiomes = (shown: BiomeGrid) => this.store.setState((s) => ({ biomes: { ...s.biomes, [key]: shown } }));
      while (b.loaded < b.rows) {
        const row = await dir.biomes(body, rowPoints(b.loaded, b.cols, b.rows));
        if (!same()) return showBiomes(b);
        b = addBiomeRow(b, row);
        if (showNow(b.loaded, b.rows)) showBiomes(b);
      }
      writeJson(this.storage, `mc.biomes.${key}`, { cols: b.cols, rows: b.rows, names: b.names, cells: b.cells });
    } catch {
      // the link dropped or doesn't know the body: try again when asked
    }
  }
}

export const terrainMaps = defineService((s) => new TerrainMaps(s.session, s.storage));
