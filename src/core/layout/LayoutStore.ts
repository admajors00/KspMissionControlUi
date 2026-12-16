import { createStore } from "zustand/vanilla";
import { type TabDef, normalizeStacks, sanitizeConfig, sanitizeTabs } from "../../../shared/config/model";
import { type KeyValueStore, readJson, writeJson } from "../lib/storage";
import { DEFAULT_CONFIG } from "./defaults";
import { migrateV1 } from "./migrate";
import { LS_LAYOUT_V1, loadV1Layouts } from "./v1";

const LS_UI = "mc.ui.v2";
const HISTORY = 60;

export interface LayoutState {
  /** The project default's tabs. */
  base: TabDef[];
  /** Where `base` came from: the build, or the dev server's live file. */
  baseFrom: "bundled" | "server";
  /** This browser's own tabs; null = follow the default. */
  mine: TabDef[] | null;
  editing: boolean;
  /** Selected item ids (edit mode), for grouping. */
  selected: string[];
  past: (TabDef[] | null)[];
  future: (TabDef[] | null)[];
}

/** The tabs in use: this browser's own, else the default. */
export const tabsOf = (s: LayoutState): TabDef[] => s.mine ?? s.base;

/**
 * This browser's console layout. Until the operator changes something it follows the project default
 * (config/default-ui.json: bundled into the build, and fetched live from the dev server so a default saved on the
 * game PC reaches everyone). Once changed, the whole layout is this browser's own (saved) until reset.
 * Every change can be undone.
 */
export class LayoutStore {
  readonly store;

  constructor(
    private readonly storage: KeyValueStore,
    base: TabDef[] = DEFAULT_CONFIG.tabs,
  ) {
    this.store = createStore<LayoutState>(() => ({
      base,
      baseFrom: "bundled",
      mine: this.load(base),
      editing: false,
      selected: [],
      past: [],
      future: [],
    }));
  }

  tabs(): TabDef[] {
    return tabsOf(this.store.getState());
  }

  // ---------- changes (undoable) ----------

  edit(fn: (tabs: TabDef[]) => TabDef[]) {
    const cur = this.tabs();
    const next = normalizeStacks(fn(cur));
    if (next !== cur) this.change(next);
  }
  /** Go back to following the project default. */
  followDefault() {
    if (this.store.getState().mine) this.change(null);
  }
  /** Replace one tab with the default's copy of it. Returns false if the default has no such tab. */
  resetTab(id: string): boolean {
    const def = this.store.getState().base.find((t) => t.id === id);
    if (!def) return false;
    this.edit((tabs) => tabs.map((t) => (t.id === id ? structuredClone(def) : t)));
    return true;
  }
  undo() {
    const { past, future, mine } = this.store.getState();
    if (!past.length) return;
    const prev = past[past.length - 1];
    this.store.setState({ mine: prev, past: past.slice(0, -1), future: [mine, ...future].slice(0, HISTORY) });
    this.persist(prev);
  }
  redo() {
    const { past, future, mine } = this.store.getState();
    if (!future.length) return;
    const next = future[0];
    this.store.setState({ mine: next, future: future.slice(1), past: [...past, mine].slice(-HISTORY) });
    this.persist(next);
  }

  // ---------- edit mode ----------

  setEditing(editing: boolean) {
    this.store.setState({ editing, selected: [] });
  }
  toggleSelected(id: string, additive: boolean) {
    const sel = this.store.getState().selected;
    const toggled = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
    const only = sel.length === 1 && sel[0] === id ? [] : [id];
    this.store.setState({ selected: additive ? toggled : only });
  }
  clearSelected() {
    this.store.setState({ selected: [] });
  }

  // ---------- the project default on the dev server ----------

  /** Fetch the live default from the dev server (no-op without one, e.g. the Telemachus-served build). */
  async loadServerDefault(): Promise<void> {
    const raw = await getJson("./__config/default");
    if (raw === null) return;
    try {
      this.store.setState({ base: sanitizeConfig(raw).tabs, baseFrom: "server" });
    } catch {
      /* not a layout: keep the bundled default */
    }
  }
  /** Is this browser on the game PC (may save the default)? Asks the dev server. */
  async whoAmI(): Promise<{ local: boolean; server: boolean }> {
    const v = (await getJson("./__config/whoami")) as { local?: unknown } | null;
    return v ? { local: !!v.local, server: true } : { local: false, server: false };
  }
  /** Write tabs as the project default (config/default-ui.json). Only the game PC is allowed. Returns an error, or null. */
  async saveAsDefault(tabs: TabDef[]): Promise<string | null> {
    try {
      const r = await fetch("./__config/default", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ tabs }) });
      if (!r.ok) return (await r.text()) || `HTTP ${r.status}`;
      await this.loadServerDefault();
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }

  // ---------- internals ----------

  private change(next: TabDef[] | null) {
    this.store.setState((s) => ({ mine: next, past: [...s.past, s.mine].slice(-HISTORY), future: [] }));
    this.persist(next);
  }

  private load(base: TabDef[]): TabDef[] | null {
    const saved = this.readSaved();
    if (saved) return saved;
    const v1 = loadV1Layouts(this.storage);
    if (!v1 || !Object.keys(v1).length) return null;
    const migrated = migrateV1(v1, base);
    this.persist(migrated);
    this.storage.remove(LS_LAYOUT_V1);
    return migrated;
  }
  private readSaved(): TabDef[] | null {
    try {
      return readJson(this.storage, LS_UI, (raw) => (raw ? sanitizeTabs((raw as { tabs: unknown }).tabs) : null));
    } catch {
      return null;
    }
  }
  private persist(mine: TabDef[] | null) {
    if (mine) writeJson(this.storage, LS_UI, { version: 2, tabs: mine });
    else this.storage.remove(LS_UI);
  }
}

/** JSON from the dev server; null without one (a static host answers with its HTML page). */
async function getJson(url: string): Promise<unknown> {
  try {
    const r = await fetch(url, { cache: "no-store" });
    return r.ok && (r.headers.get("content-type") ?? "").includes("json") ? await r.json() : null;
  } catch {
    return null;
  }
}
