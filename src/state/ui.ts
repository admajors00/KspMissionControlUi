import { useMemo } from "react";
import { create } from "zustand";
import { DEFAULT_CONFIG } from "../config/defaults";
import { migrateV1 } from "../config/migrate";
import { type TabDef, normalizeStacks, sanitizeConfig, sanitizeTabs } from "../../shared/config/model";
import { LS_LAYOUT_V1, loadV1Layouts } from "./layout";

/**
 * This browser's console layout. Until the operator changes something it follows the project default
 * (config/default-ui.json: bundled into the build, and fetched live from the dev server so a default saved on the
 * game PC reaches everyone). Once changed, the whole layout is this browser's own (localStorage) until reset.
 * Every change can be undone.
 */

const LS_UI = "mc.ui.v2";
const HISTORY = 60;

interface UiState {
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

function loadMine(base: TabDef[]): TabDef[] | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(LS_UI);
    if (raw) return sanitizeTabs(JSON.parse(raw).tabs);
  } catch {
    /* fall through */
  }
  const v1 = loadV1Layouts();
  if (v1 && Object.keys(v1).length) {
    const migrated = migrateV1(v1, base);
    persist(migrated);
    try {
      localStorage.removeItem(LS_LAYOUT_V1);
    } catch {
      /* ignore */
    }
    return migrated;
  }
  return null;
}

function persist(mine: TabDef[] | null) {
  try {
    if (mine) localStorage.setItem(LS_UI, JSON.stringify({ version: 2, tabs: mine }));
    else localStorage.removeItem(LS_UI);
  } catch {
    /* storage full or blocked: the layout still works for this visit */
  }
}

export const useUi = create<UiState>(() => ({
  base: DEFAULT_CONFIG.tabs,
  baseFrom: "bundled",
  mine: loadMine(DEFAULT_CONFIG.tabs),
  editing: false,
  selected: [],
  past: [],
  future: [],
}));

/** Hook: the tabs in use (this browser's own, else the default). */
export function useTabs(): TabDef[] {
  const mine = useUi((s) => s.mine);
  const base = useUi((s) => s.base);
  return mine ?? base;
}

export const currentTabs = () => useUi.getState().mine ?? useUi.getState().base;

/** Apply an edit to this browser's layout (undoable). */
export function editTabs(fn: (tabs: TabDef[]) => TabDef[]) {
  const s = useUi.getState();
  const cur = s.mine ?? s.base;
  const next = normalizeStacks(fn(cur));
  if (next === cur) return;
  useUi.setState({ mine: next, past: [...s.past, s.mine].slice(-HISTORY), future: [] });
  persist(next);
}

export function undo() {
  const s = useUi.getState();
  if (!s.past.length) return;
  const prev = s.past[s.past.length - 1];
  useUi.setState({ mine: prev, past: s.past.slice(0, -1), future: [s.mine, ...s.future].slice(0, HISTORY) });
  persist(prev);
}

export function redo() {
  const s = useUi.getState();
  if (!s.future.length) return;
  const next = s.future[0];
  useUi.setState({ mine: next, future: s.future.slice(1), past: [...s.past, s.mine].slice(-HISTORY) });
  persist(next);
}

/** Go back to following the project default (undoable). */
export function followDefault() {
  const s = useUi.getState();
  if (!s.mine) return;
  useUi.setState({ mine: null, past: [...s.past, s.mine].slice(-HISTORY), future: [] });
  persist(null);
}

/** Replace one tab with the default's copy of it (undoable). Returns false if the default has no such tab. */
export function resetTab(id: string): boolean {
  const def = useUi.getState().base.find((t) => t.id === id);
  if (!def) return false;
  editTabs((tabs) => tabs.map((t) => (t.id === id ? structuredClone(def) : t)));
  return true;
}

export function setEditing(editing: boolean) {
  useUi.setState({ editing, selected: [] });
}

export function toggleSelected(id: string, additive: boolean) {
  const sel = useUi.getState().selected;
  useUi.setState({ selected: additive ? (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]) : sel.length === 1 && sel[0] === id ? [] : [id] });
}

export function clearSelected() {
  useUi.setState({ selected: [] });
}

// ---------- the project default on the dev server ----------

/** Fetch the live default from the dev server (no-op without one, e.g. the Telemachus-served build). */
export async function loadServerDefault(): Promise<void> {
  try {
    const r = await fetch("./__config/default", { cache: "no-store" });
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return;
    const cfg = sanitizeConfig(await r.json());
    useUi.setState({ base: cfg.tabs, baseFrom: "server" });
  } catch {
    /* no dev server */
  }
}

/** Is this browser on the game PC (may save the default)? Asks the dev server. */
export async function whoAmI(): Promise<{ local: boolean; server: boolean }> {
  try {
    const r = await fetch("./__config/whoami", { cache: "no-store" });
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return { local: false, server: false };
    const v = await r.json();
    return { local: !!v.local, server: true };
  } catch {
    return { local: false, server: false };
  }
}

/** Write tabs as the project default (config/default-ui.json). Only the game PC is allowed. */
export async function saveAsDefault(tabs: TabDef[]): Promise<string | null> {
  try {
    const r = await fetch("./__config/default", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ tabs }) });
    if (!r.ok) return (await r.text()) || `HTTP ${r.status}`;
    await loadServerDefault();
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

/** Hook: a tab by id from the tabs in use. */
export function useTab(id: string): TabDef | undefined {
  const tabs = useTabs();
  return useMemo(() => tabs.find((t) => t.id === id), [tabs, id]);
}
