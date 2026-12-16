/**
 * The console layout as data: tabs, each a list of items on a 12-column grid. An item is a panel (a registered
 * panel type plus its settings), an empty spacer, or a group holding more items on its own 12-column grid.
 * Pure functions only (unit tested); the store in src/core/layout/LayoutStore.ts applies them and keeps undo history.
 */

import { type RoleDef, sanitizeRoles } from "../ops/roles";

export const MIN_SPAN = 1;
export const MAX_SPAN = 12;
export const MIN_HEIGHT = 40;
export const MAX_HEIGHT = 2000;

interface ItemBase {
  id: string;
  /** Width in grid columns, 1–12, of the grid the item sits in. */
  span: number;
  /** Fixed height in px; absent = as tall as its content. */
  height?: number;
}

export interface PanelItem extends ItemBase {
  kind: "panel";
  /** A panel type registered by a feature (src/features). */
  type: string;
  /** Overrides the type's title. */
  title?: string;
  hazard?: boolean;
  /** Type-specific settings (data fields, camera, switches…). */
  config?: Record<string, unknown>;
}

export interface SpacerItem extends ItemBase {
  kind: "spacer";
}

export interface GroupItem extends ItemBase {
  kind: "group";
  title?: string;
  /** Draw a frame and title plate around the group. */
  frame?: boolean;
  /**
   * "grid" (default): its own 12-column grid. "stack": items one above the other, full width, so windows can sit
   * above and below each other next to a taller one. Stacks are made by dropping onto an item's top or bottom edge
   * and dissolve when one item is left (see normalizeStacks).
   */
  layout?: "grid" | "stack";
  items: Item[];
}

export const isStack = (it: Item | null | undefined): it is GroupItem & { layout: "stack" } => !!it && it.kind === "group" && it.layout === "stack";

export type Item = PanelItem | SpacerItem | GroupItem;

export interface TabDef {
  id: string;
  name: string;
  sub: string;
  /** Role ids that see this tab; absent or empty = everyone. */
  roles?: string[];
  items: Item[];
}

export interface UiConfig {
  version: 2;
  tabs: TabDef[];
  roles: RoleDef[];
}

/** Where an item goes: a tab, optionally inside a group, at an index (past the end = append). */
export interface Dest {
  tab: string;
  group?: string | null;
  index?: number;
}

// ---------- ids ----------

let seq = 0;
export function newId(prefix = "i"): string {
  return `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

/** A deep copy with fresh ids throughout (for duplicate / copy to tab). */
export function cloneItem(item: Item): Item {
  const copy = structuredClone(item) as Item;
  const renew = (it: Item) => {
    it.id = newId();
    if (it.kind === "group") it.items.forEach(renew);
  };
  renew(copy);
  return copy;
}

export function allItems(items: Item[]): Item[] {
  return items.flatMap((it) => (it.kind === "group" ? [it, ...allItems(it.items)] : [it]));
}

// ---------- finding ----------

export interface Found {
  tab: TabDef;
  /** The list that holds the item (a tab's or a group's items). */
  list: Item[];
  index: number;
  item: Item;
  /** The group holding it, if any. */
  parent: GroupItem | null;
}

export function findItem(tabs: TabDef[], id: string): Found | null {
  for (const tab of tabs) {
    const walk = (list: Item[], parent: GroupItem | null): Found | null => {
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        if (it.id === id) return { tab, list, index: i, item: it, parent };
        if (it.kind === "group") {
          const f = walk(it.items, it);
          if (f) return f;
        }
      }
      return null;
    };
    const f = walk(tab.items, null);
    if (f) return f;
  }
  return null;
}

function containerOf(tabs: TabDef[], dest: Dest): Item[] | null {
  const tab = tabs.find((t) => t.id === dest.tab);
  if (!tab) return null;
  if (!dest.group) return tab.items;
  const g = findItem([tab], dest.group)?.item;
  return g?.kind === "group" ? g.items : null;
}

// ---------- edits (all return new tabs; the input is never changed) ----------

const copyTabs = (tabs: TabDef[]): TabDef[] => structuredClone(tabs);

/** Fields an edit may change on any kind of item (those that don't apply to it are ignored). */
export interface ItemPatch {
  span?: number;
  height?: number;
  title?: string;
  hazard?: boolean;
  frame?: boolean;
  layout?: "grid" | "stack";
  config?: Record<string, unknown>;
}

export function updateItem(tabs: TabDef[], id: string, patch: ItemPatch): TabDef[] {
  const next = copyTabs(tabs);
  const f = findItem(next, id);
  if (!f) return tabs;
  const allowed: (keyof ItemPatch)[] = f.item.kind === "panel" ? ["span", "height", "title", "hazard", "config"] : f.item.kind === "group" ? ["span", "height", "title", "frame", "layout"] : ["span", "height"];
  const merged = { ...f.item } as Item & ItemPatch;
  for (const k of allowed) if (k in patch) (merged as unknown as Record<string, unknown>)[k] = patch[k];
  for (const k of allowed) if (merged[k] === undefined) delete (merged as unknown as Record<string, unknown>)[k];
  merged.span = clampSpan(merged.span);
  if (merged.height !== undefined) merged.height = clampHeight(merged.height);
  if (isStack(merged)) merged.items = merged.items.map((c) => ({ ...c, span: merged.span }));
  f.list[f.index] = merged;
  return next;
}

export const clampSpan = (n: number) => Math.max(MIN_SPAN, Math.min(MAX_SPAN, Math.round(Number(n) || MAX_SPAN)));
export const clampHeight = (n: number) => Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.round(Number(n) || MIN_HEIGHT)));

export function insertItem(tabs: TabDef[], item: Item, dest: Dest): TabDef[] {
  const next = copyTabs(tabs);
  const list = containerOf(next, dest);
  if (!list) return tabs;
  const i = dest.index === undefined ? list.length : Math.max(0, Math.min(list.length, dest.index));
  list.splice(i, 0, item);
  return next;
}

export function removeItem(tabs: TabDef[], id: string): TabDef[] {
  const next = copyTabs(tabs);
  const f = findItem(next, id);
  if (!f) return tabs;
  f.list.splice(f.index, 1);
  return next;
}

/** True when `id` is `ancestor` or sits somewhere inside it. */
export function isWithin(tabs: TabDef[], id: string, ancestor: string): boolean {
  if (id === ancestor) return true;
  const a = findItem(tabs, ancestor)?.item;
  return a?.kind === "group" && allItems(a.items).some((x) => x.id === id);
}

/** Move an item (and, for a group, everything in it) to a new place, possibly on another tab or into a group. */
export function moveItem(tabs: TabDef[], id: string, dest: Dest): TabDef[] {
  const f = findItem(tabs, id);
  if (!f) return tabs;
  if (dest.group && isWithin(tabs, dest.group, id)) return tabs; // a group can't go inside itself
  let index = dest.index;
  const sameList = (dest.group ?? null) === (f.parent?.id ?? null) && dest.tab === f.tab.id;
  if (sameList && index !== undefined && index > f.index) index -= 1; // account for the removal
  const without = removeItem(tabs, id);
  return insertItem(without, f.item, { ...dest, index });
}

/** Insert a fresh copy right after the original. */
export function duplicateItem(tabs: TabDef[], id: string): { tabs: TabDef[]; copyId: string | null } {
  const f = findItem(tabs, id);
  if (!f) return { tabs, copyId: null };
  const copy = cloneItem(f.item);
  return { tabs: insertItem(tabs, copy, { tab: f.tab.id, group: f.parent?.id ?? null, index: f.index + 1 }), copyId: copy.id };
}

/** Copy an item (with fresh ids) to the end of another tab. */
export function copyItemToTab(tabs: TabDef[], id: string, tabId: string): TabDef[] {
  const f = findItem(tabs, id);
  if (!f) return tabs;
  return insertItem(tabs, cloneItem(f.item), { tab: tabId });
}

/**
 * Wrap items that share one container in a new group, placed where the first of them was. Items in other
 * containers than the first one's are ignored. Returns the group's id.
 */
export function groupItems(tabs: TabDef[], ids: string[], title = "GROUP"): { tabs: TabDef[]; groupId: string | null } {
  const first = ids.map((id) => findItem(tabs, id)).find(Boolean);
  if (!first) return { tabs, groupId: null };
  const parentId = first.parent?.id ?? null;
  const members = first.list.filter((it) => ids.includes(it.id) && !ids.some((o) => o !== it.id && isWithin(tabs, it.id, o)));
  if (!members.length) return { tabs, groupId: null };
  const at = first.list.findIndex((it) => it.id === members[0].id);
  const group: GroupItem = { id: newId("g"), kind: "group", span: 12, title, frame: true, items: structuredClone(members) };
  let next = tabs;
  for (const m of members) next = removeItem(next, m.id);
  next = insertItem(next, group, { tab: first.tab.id, group: parentId, index: at });
  return { tabs: next, groupId: group.id };
}

/** Replace a group with its items, in place. */
export function ungroup(tabs: TabDef[], id: string): TabDef[] {
  const f = findItem(tabs, id);
  if (!f || f.item.kind !== "group") return tabs;
  const next = copyTabs(tabs);
  const g = findItem(next, id)!;
  g.list.splice(g.index, 1, ...(g.item as GroupItem).items);
  return next;
}

// ---------- above / below ----------

/**
 * Put `item` (not in the tabs) above or below `targetId`. Inside a stack it joins that stack; otherwise the target
 * is replaced, in place, by a new unframed stack holding both, as wide as the target was.
 */
export function placeVertically(tabs: TabDef[], item: Item, targetId: string, side: "above" | "below"): TabDef[] {
  const next = copyTabs(tabs);
  const f = findItem(next, targetId);
  if (!f) return tabs;
  if (isStack(f.parent)) {
    f.list.splice(side === "above" ? f.index : f.index + 1, 0, { ...item, span: f.parent.span } as Item);
    return next;
  }
  const target = f.item;
  const added = { ...item, span: target.span } as Item;
  const stack: GroupItem = {
    id: newId("k"),
    kind: "group",
    layout: "stack",
    frame: false,
    span: target.span,
    items: side === "above" ? [added, target] : [target, added],
  };
  f.list[f.index] = stack;
  return next;
}

/** Move an existing item above or below another (no-op onto itself or into its own group). */
export function moveVertically(tabs: TabDef[], id: string, targetId: string, side: "above" | "below"): TabDef[] {
  if (id === targetId || isWithin(tabs, targetId, id)) return tabs;
  const f = findItem(tabs, id);
  if (!f) return tabs;
  return placeVertically(removeItem(tabs, id), f.item, targetId, side);
}

/**
 * Tidy stacks after an edit: an empty stack goes, a stack left with one item is replaced by that item (taking the
 * stack's width), and a stack directly inside another stack is flattened into it. Returns the same array if nothing
 * changed.
 */
export function normalizeStacks(tabs: TabDef[]): TabDef[] {
  let changed = false;
  const fix = (list: Item[], inStack: boolean): Item[] => {
    const out: Item[] = [];
    for (const it of list) {
      if (it.kind !== "group") {
        out.push(it);
        continue;
      }
      const items = fix(it.items, isStack(it));
      if (items !== it.items) changed = true;
      const g = items === it.items ? it : { ...it, items };
      if (isStack(g) && (g.items.length <= 1 || inStack)) {
        changed = true;
        out.push(...g.items.map((c) => (inStack ? c : { ...c, span: g.span })));
        continue;
      }
      out.push(g);
    }
    return out.length === list.length && out.every((x, i) => x === list[i]) ? list : out;
  };
  const next = tabs.map((t) => {
    const items = fix(t.items, false);
    return items === t.items ? t : { ...t, items };
  });
  return changed ? next : tabs;
}

// ---------- tabs ----------

export function tabIdFrom(name: string, taken: string[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 20) || "tab";
  let id = base;
  for (let i = 2; taken.includes(id); i++) id = `${base}-${i}`;
  return id;
}

export function addTab(tabs: TabDef[], name: string, sub = "", at = tabs.length): { tabs: TabDef[]; id: string } {
  const id = tabIdFrom(name, tabs.map((t) => t.id));
  const next = copyTabs(tabs);
  next.splice(at, 0, { id, name: name.trim().toUpperCase() || "NEW TAB", sub: sub.trim().toUpperCase(), items: [] });
  return { tabs: next, id };
}

export function updateTab(tabs: TabDef[], id: string, patch: Partial<Pick<TabDef, "name" | "sub" | "roles">>): TabDef[] {
  return tabs.map((t) =>
    t.id === id
      ? {
          ...t,
          ...(patch.name !== undefined ? { name: patch.name.trim().toUpperCase() || t.name } : {}),
          ...(patch.sub !== undefined ? { sub: patch.sub.trim().toUpperCase() } : {}),
          ...(patch.roles !== undefined ? { roles: patch.roles.length ? [...patch.roles] : undefined } : {}),
        }
      : t,
  );
}

export function removeTab(tabs: TabDef[], id: string): TabDef[] {
  return tabs.length <= 1 ? tabs : tabs.filter((t) => t.id !== id);
}

export function moveTab(tabs: TabDef[], id: string, to: number): TabDef[] {
  const from = tabs.findIndex((t) => t.id === id);
  if (from < 0) return tabs;
  const next = [...tabs];
  const [t] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, t);
  return next;
}

export function duplicateTab(tabs: TabDef[], id: string): { tabs: TabDef[]; id: string | null } {
  const i = tabs.findIndex((t) => t.id === id);
  if (i < 0) return { tabs, id: null };
  const src = tabs[i];
  const newTabId = tabIdFrom(`${src.id}-copy`, tabs.map((t) => t.id));
  const copy: TabDef = { ...structuredClone(src), id: newTabId, name: `${src.name} 2`, items: src.items.map(cloneItem) };
  const next = [...tabs];
  next.splice(i + 1, 0, copy);
  return { tabs: next, id: newTabId };
}

// ---------- validation ----------

function sanitizeItem(raw: unknown, depth: number): Item | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const id = typeof o.id === "string" && o.id ? o.id.slice(0, 64) : newId();
  const base = { id, span: clampSpan(Number(o.span) || 12), ...(typeof o.height === "number" ? { height: clampHeight(o.height) } : {}) };
  if (o.kind === "spacer") return { ...base, kind: "spacer" };
  if (o.kind === "group") {
    if (depth > 4) return null;
    return {
      ...base,
      kind: "group",
      ...(typeof o.title === "string" ? { title: o.title.slice(0, 80) } : {}),
      frame: o.frame !== false,
      ...(o.layout === "stack" ? { layout: "stack" as const } : {}),
      items: Array.isArray(o.items) ? o.items.map((x) => sanitizeItem(x, depth + 1)).filter((x): x is Item => !!x) : [],
    };
  }
  if (o.kind === "panel" && typeof o.type === "string") {
    return {
      ...base,
      kind: "panel",
      type: o.type,
      ...(typeof o.title === "string" ? { title: o.title.slice(0, 80) } : {}),
      ...(typeof o.hazard === "boolean" ? { hazard: o.hazard } : {}),
      ...(o.config && typeof o.config === "object" && !Array.isArray(o.config) ? { config: o.config as Record<string, unknown> } : {}),
    };
  }
  return null;
}

/** Validate tabs from a file, storage or an import; drops anything malformed, makes ids unique. */
export function sanitizeTabs(raw: unknown): TabDef[] {
  if (!Array.isArray(raw)) throw new Error("tabs must be a list");
  const seenTabs = new Set<string>();
  const seenItems = new Set<string>();
  const out: TabDef[] = [];
  for (const t of raw) {
    if (!t || typeof t !== "object") continue;
    const o = t as Record<string, unknown>;
    let id = typeof o.id === "string" && o.id ? o.id.slice(0, 40) : tabIdFrom(String(o.name ?? "tab"), [...seenTabs]);
    if (seenTabs.has(id)) id = tabIdFrom(id, [...seenTabs]);
    seenTabs.add(id);
    const items = Array.isArray(o.items) ? o.items.map((x) => sanitizeItem(x, 0)).filter((x): x is Item => !!x) : [];
    for (const it of allItems(items)) {
      if (seenItems.has(it.id)) it.id = newId();
      seenItems.add(it.id);
    }
    out.push({
      id,
      name: (typeof o.name === "string" && o.name.trim() ? o.name : id).slice(0, 24).toUpperCase(),
      sub: typeof o.sub === "string" ? o.sub.slice(0, 24).toUpperCase() : "",
      ...(Array.isArray(o.roles) && o.roles.length ? { roles: o.roles.filter((r): r is string => typeof r === "string") } : {}),
      items,
    });
  }
  if (!out.length) throw new Error("no tabs");
  return out;
}

export function sanitizeConfig(raw: unknown): UiConfig {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { version: 2, tabs: sanitizeTabs(o.tabs), roles: sanitizeRoles(o.roles) };
}
