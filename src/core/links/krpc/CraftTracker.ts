import type { SpaceCenter } from "@krpc-org/krpc";
import { SharedRequest } from "../../lib/shared";
import type { CraftInfo, CraftSelection } from "../types";
import { type CraftHandles, resolveCraftHandles } from "./handles";
import type { KrpcSession, StreamHandle } from "../../../../shared/krpc/session";

/** Craft types shown in the picker: things a person flies, not debris, flags or asteroids. */
const FLYABLE = new Set(["base", "lander", "plane", "probe", "relay", "rover", "ship", "station", "eva"]);

export interface SelectionStore {
  load(): { id: string; name: string } | null;
  save(sel: { id: string; name: string } | null): void;
}

/**
 * Knows which craft exist, which one KSP has active, which one this browser follows, and keeps the remote
 * handles for that craft current (re-resolving them after a craft or SOI change).
 */
export class CraftTracker {
  private session: KrpcSession | null = null;
  private readonly vessels = new Map<string, SpaceCenter.Vessel>();
  private readonly craftList = new SharedRequest<CraftInfo[]>(2000);
  private names = new Map<string, string>();
  private activeId: string | null = null;
  private selection: { id: string; name: string } | null;
  private resolvedId: string | null = null;
  private handles: CraftHandles | null = null;
  private lost = false;
  private token = 0;
  private sessionStreams: StreamHandle[] = [];
  private bodyStream: StreamHandle | null = null;
  private readonly handleListeners = new Set<(h: CraftHandles | null) => void>();
  private readonly changeListeners = new Set<() => void>();

  constructor(private readonly store: SelectionStore) {
    this.selection = store.load();
  }

  // ---------- queries ----------
  getSelection(): CraftSelection {
    return this.selection?.id ?? null;
  }
  getSelectionName(): string | null {
    return this.selection?.name ?? null;
  }
  getActiveId(): string | null {
    return this.activeId;
  }
  getResolvedId(): string | null {
    return this.resolvedId;
  }
  getHandles(): CraftHandles | null {
    return this.handles;
  }
  /** The selected craft can't be found (destroyed, recovered, or in another save). */
  isLost(): boolean {
    return this.lost;
  }
  followsActive(): boolean {
    return this.resolvedId !== null && this.resolvedId === this.activeId;
  }
  /** The next listCraft asks the game again. */
  forgetCraftList(): void {
    this.craftList.forget();
  }

  vesselById(id: string): SpaceCenter.Vessel | undefined {
    return this.vessels.get(id);
  }

  onHandles(l: (h: CraftHandles | null) => void): () => void {
    this.handleListeners.add(l);
    return () => this.handleListeners.delete(l);
  }
  onChange(l: () => void): () => void {
    this.changeListeners.add(l);
    return () => this.changeListeners.delete(l);
  }

  // ---------- commands ----------
  select(id: CraftSelection): void {
    if (id === null) this.selection = null;
    else this.selection = { id, name: this.names.get(id) ?? this.selection?.name ?? id };
    this.store.save(this.selection);
    this.lost = false;
    void this.reresolve();
  }

  async attach(session: KrpcSession | null): Promise<void> {
    for (const s of this.sessionStreams) void s.remove().catch(() => {});
    this.sessionStreams = [];
    void this.bodyStream?.remove().catch(() => {});
    this.bodyStream = null;
    this.vessels.clear();
    this.session = session;
    this.activeId = null;
    if (!session) {
      this.setResolved(null, null);
      return;
    }
    try {
      await this.listCraft(); // learn ids, and re-find a remembered selection by name
      this.sessionStreams.push(
        await session.stream(
          () => session.spaceCenter.getActiveVessel(),
          (v) => {
            const id = v ? this.remember(v) : null;
            if (id === this.activeId) return;
            this.activeId = id;
            this.craftList.forget(); // the list marks the active craft
            void this.reresolve();
          },
          () => {},
          2,
        ),
      );
    } catch {
      // The connection dropped while starting; KrpcConnection will reconnect.
    }
  }

  /**
   * Every flyable craft. About nine calls per craft, and the craft picker, the target list and the map trackers all
   * ask, so callers within a couple of seconds share one answer.
   */
  listCraft(): Promise<CraftInfo[]> {
    const s = this.session;
    if (!s) return Promise.resolve([]);
    return this.craftList.get(s, () => this.readCraft(s));
  }

  private async readCraft(s: KrpcSession): Promise<CraftInfo[]> {
    const all = await s.spaceCenter.getVessels();
    const rows = await Promise.all(
      all.map(async (v) => {
        try {
          const type = (await v.getType()).name;
          if (!FLYABLE.has(type)) return null;
          const [name, situation, loaded, packed, physicsRange, orbit] = await Promise.all([
            v.getName(),
            v.getSituation(),
            v.getLoaded(),
            v.getPacked(),
            v.getPhysicsRange(),
            v.getOrbit(),
          ]);
          const body = await (await orbit.getBody()).getName();
          const id = this.remember(v, name);
          return { id, name, type, situation: situation.name, body, isActive: id === this.activeId, loaded, packed, physicsRange } satisfies CraftInfo;
        } catch {
          return null; // destroyed while we asked about it
        }
      }),
    );
    const list = rows.filter((r): r is CraftInfo => r !== null).sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name));
    // Re-find a remembered selection whose id changed (new game session): match by name.
    if (this.selection && !this.vessels.has(this.selection.id)) {
      const byName = list.find((c) => c.name === this.selection!.name);
      if (byName) {
        this.selection = { id: byName.id, name: byName.name };
        this.store.save(this.selection);
      }
    }
    return list;
  }

  // ---------- internals ----------
  private remember(v: SpaceCenter.Vessel, name?: string): string {
    const id = this.session!.idOf(v);
    this.vessels.set(id, v);
    if (name) this.names.set(id, name);
    return id;
  }

  private async reresolve() {
    const s = this.session;
    if (!s) return;
    let target: string | null = this.selection ? this.selection.id : this.activeId;
    if (this.selection && !this.vessels.has(this.selection.id)) {
      await this.listCraft().catch(() => []);
      target = this.selection && this.vessels.has(this.selection.id) ? this.selection.id : null;
      this.lost = target === null;
    }
    if (target === this.resolvedId && this.handles) {
      this.emitChange();
      return;
    }
    const token = ++this.token;
    if (target === null) {
      this.setResolved(null, null);
      return;
    }
    try {
      const vessel = this.vessels.get(target)!;
      const h = await resolveCraftHandles(vessel);
      if (token !== this.token) return;
      this.setResolved(target, h);
      await this.watchBody(h, token);
    } catch {
      if (token !== this.token) return;
      this.lost = this.selection !== null;
      this.setResolved(null, null);
    }
  }

  /** Reference frames belong to a body: re-resolve the handles when the craft changes SOI. */
  private async watchBody(h: CraftHandles, token: number) {
    const s = this.session;
    if (!s) return;
    void this.bodyStream?.remove().catch(() => {});
    const startId = s.idOf(h.body);
    this.bodyStream = await s.stream(
      () => h.orbit.getBody(),
      (b) => {
        if (token !== this.token || !b || s.idOf(b) === startId) return;
        this.resolvedId = null; // force a fresh resolve
        void this.reresolve();
      },
      () => {},
      1,
    );
  }

  private setResolved(id: string | null, h: CraftHandles | null) {
    const changed = id !== this.resolvedId || h !== this.handles;
    this.resolvedId = id;
    this.handles = h;
    if (changed) for (const l of this.handleListeners) l(h);
    this.emitChange();
  }
  private emitChange() {
    for (const l of this.changeListeners) l();
  }
}
