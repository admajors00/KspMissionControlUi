import { createStore } from "zustand/vanilla";
import { defineService } from "../../app/services";
import { type KeyValueStore, readJson, writeJson } from "../../core/lib/storage";
import type { SurfaceDirectory } from "../../core/links/types";
import type { GameSession } from "../../core/services/GameSession";
import { type HeightGrid, addRow, emptyGrid, isComplete, parseHeightGrid, rowPoints } from "./terrain";

const keyOf = (body: string) => `mc.terrain.${body}`;

/**
 * Height grids of the bodies, read through the surface link a row at a time (so a map fills in as they come) and kept
 * in this browser once complete, so each body is read only once. A grid stops loading if the link changes, and
 * carries on from where it was when asked again.
 */
export class TerrainMaps {
  readonly store = createStore<Record<string, HeightGrid>>(() => ({}));
  private readonly loading = new Set<string>();

  constructor(
    private readonly session: Pick<GameSession, "surface">,
    private readonly storage: KeyValueStore,
  ) {}

  /** Have this body's grid loaded (if it isn't already, and a link can). Safe to call often. */
  want(body: string): void {
    if (!body || this.loading.has(body)) return;
    const have = this.grid(body);
    if (have && isComplete(have)) return;
    const saved = have ? null : readJson(this.storage, keyOf(body), parseHeightGrid);
    if (saved) {
      this.put(body, saved);
      return;
    }
    const dir = this.session.surface();
    if (!dir) return;
    this.loading.add(body);
    void this.load(body, dir).finally(() => this.loading.delete(body));
  }

  grid(body: string): HeightGrid | undefined {
    return this.store.getState()[body];
  }

  private async load(body: string, dir: SurfaceDirectory): Promise<void> {
    try {
      let g = this.grid(body) ?? emptyGrid(await dir.hasOcean(body));
      while (!isComplete(g)) {
        const heights = await dir.terrain(body, rowPoints(g.loaded, g.cols, g.rows));
        if (this.session.surface() !== dir) return; // another connection: maybe another game
        g = addRow(g, heights);
        this.put(body, g);
      }
      writeJson(this.storage, keyOf(body), { cols: g.cols, rows: g.rows, ocean: g.ocean, heights: g.heights });
    } catch {
      // the link dropped or doesn't know the body: try again when asked
    }
  }

  private put(body: string, g: HeightGrid) {
    this.store.setState((s) => ({ ...s, [body]: g }));
  }
}

export const terrainMaps = defineService((s) => new TerrainMaps(s.session, s.storage));
