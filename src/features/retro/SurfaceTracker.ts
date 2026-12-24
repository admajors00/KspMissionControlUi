import { createStore } from "zustand/vanilla";
import { defineService } from "../../app/services";
import { PolledTask } from "../../core/lib/polling";
import type { BodyInfo, CraftInfo, SurfacePosition, SurfaceWaypoint } from "../../core/links/types";
import type { GameSession } from "../../core/services/GameSession";

const POLL_MS = 2000;
const LIST_MS = 15_000;

export interface SurfaceState {
  /** Craft in flight (and on the ground), when a link can list them (kRPC). */
  craft: CraftInfo[];
  /** Where the watched craft are, by id. */
  positions: Record<string, SurfacePosition>;
  waypoints: SurfaceWaypoint[];
  /** The game's launch sites, or null until it has said (or when it can't: then the map shows the stock ones). */
  sites: SurfaceWaypoint[] | null;
  /** Radius and rotation of the bodies, when a link knows them (modded systems differ from the stock table). */
  bodies: BodyInfo[];
}
const NOTHING: SurfaceState = { craft: [], positions: {}, waypoints: [], sites: null, bodies: [] };

/**
 * What the ground track maps show besides the followed craft: other craft and where they are, and the waypoints. The
 * craft list and waypoints change slowly, so they are read every 15 s; the watched craft's positions every 2 s
 * (a rover drives).
 */
export class SurfaceTracker {
  readonly store = createStore<SurfaceState>(() => NOTHING);
  private readonly poll = new PolledTask(() => this.read(), POLL_MS);
  private readonly wanted = new Set<readonly string[]>();
  private from: unknown = null;
  private listedAt = -Infinity;

  constructor(
    private readonly session: Pick<GameSession, "surface" | "craftDirectory" | "orbits">,
    private readonly now: () => number = Date.now,
  ) {}

  /** Keep reading, with these craft's positions, until the returned function is called. */
  watch(craftIds: readonly string[]): () => void {
    const ids = [...craftIds];
    this.wanted.add(ids);
    const stop = this.poll.watch();
    return () => {
      this.wanted.delete(ids);
      stop();
    };
  }

  async read(): Promise<void> {
    const dir = this.session.surface();
    if (dir !== this.from) {
      // Another connection: its ids mean nothing here, and it may be another save
      this.from = dir;
      this.listedAt = -Infinity;
      this.store.setState(NOTHING);
    }
    if (!dir) return;
    const keep = async <T>(ask: Promise<T> | undefined, put: (v: T) => Partial<SurfaceState>) => {
      try {
        const v = await ask;
        if (v !== undefined && this.from === dir) this.store.setState(put(v));
      } catch {
        // the link dropped, or the game is between scenes; a failed read keeps what we had
      }
    };
    if (this.now() - this.listedAt >= LIST_MS) {
      this.listedAt = this.now();
      await Promise.all([
        keep(this.session.craftDirectory()?.listCraft(), (craft) => ({ craft })),
        keep(dir.waypoints(), (waypoints) => ({ waypoints })),
        this.store.getState().bodies.length ? undefined : keep(this.session.orbits()?.listBodies(), (bodies) => ({ bodies })),
        // launch sites don't move during a game: asked once per connection
        this.store.getState().sites ? undefined : keep(dir.launchSites(), (sites) => ({ sites })),
      ]);
    }
    const { craft } = this.store.getState();
    const ids = [...new Set([...this.wanted].flat())].filter((id) => craft.some((c) => c.id === id));
    await keep(ids.length ? dir.craftPositions(ids) : Promise.resolve({}), (positions) => ({ positions }));
  }
}

export const surfaceTracker = defineService((s) => new SurfaceTracker(s.session));
