import { createStore } from "zustand/vanilla";
import type { OrbitState } from "../../../shared/domain/kepler";
import { defineService } from "../../app/services";
import { PolledTask } from "../../core/lib/polling";
import type { BodyInfo, CraftInfo, OrbitDirectory } from "../../core/links/types";
import type { GameSession } from "../../core/services/GameSession";

const POLL_MS = 2000;
const LIST_MS = 15_000;

export interface OrbitTrackerState {
  bodies: BodyInfo[];
  /** Craft in flight, when a link can list them (kRPC). */
  craft: CraftInfo[];
  /** Orbits of the craft being watched, by id. */
  orbits: Record<string, OrbitState>;
}
const NOTHING: OrbitTrackerState = { bodies: [], craft: [], orbits: {} };

/**
 * Reads the orbits of bodies and other craft while a map shows them. An orbit says where its craft is at any time, so
 * only craft near the active one (which may be under thrust) are read often; the rest come with the craft list.
 */
export class OrbitTracker {
  readonly store = createStore<OrbitTrackerState>(() => NOTHING);
  private readonly poll = new PolledTask(() => this.read(), POLL_MS);
  private readonly wanted = new Set<readonly string[]>();
  private from: OrbitDirectory | null = null;
  private listedAt = 0;

  constructor(
    private readonly session: Pick<GameSession, "orbits" | "craftDirectory">,
    private readonly now: () => number = Date.now,
  ) {}

  /** Keep reading, with these craft's orbits, until the returned function is called. */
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
    const dir = this.session.orbits();
    if (dir !== this.from) {
      // Another connection: its ids mean nothing here, and it may be another save
      this.from = dir;
      this.listedAt = 0;
      this.store.setState(NOTHING);
    }
    if (!dir) return;
    /** Keep an answer, unless the link changed while waiting. A failed read keeps what we had and is tried again. */
    const keep = async <T>(ask: Promise<T>, put: (v: T) => Partial<OrbitTrackerState>) => {
      try {
        const v = await ask;
        if (this.from === dir) this.store.setState(put(v));
      } catch {
        // the link dropped, or the game is between scenes
      }
    };
    if (!this.store.getState().bodies.length) await keep(dir.listBodies(), (bodies) => ({ bodies }));

    const craft = dir.craftOrbits ? this.session.craftDirectory() : null;
    if (!craft || !dir.craftOrbits) return;
    const listing = this.now() - this.listedAt >= LIST_MS;
    if (listing) {
      this.listedAt = this.now();
      await keep(craft.listCraft(), (list) => ({ craft: list }));
    }
    const { craft: list, orbits: had } = this.store.getState();
    const ids = [...new Set([...this.wanted].flat())].filter((id) => list.some((c) => c.id === id));
    const due = ids.filter((id) => listing || !had[id] || list.find((c) => c.id === id)?.packed === false);
    if (due.length || Object.keys(had).length > ids.length)
      await keep(dir.craftOrbits(due), (got) => ({
        orbits: Object.fromEntries(ids.flatMap((id) => (got[id] ? [[id, got[id]]] : due.includes(id) || !had[id] ? [] : [[id, had[id]]]))),
      }));
  }
}

export const orbitTracker = defineService((s) => new OrbitTracker(s.session));
