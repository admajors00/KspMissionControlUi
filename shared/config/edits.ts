/** Edits of the layout tree: each takes tabs and returns new ones, leaving its input alone. */
import { type GroupItem, isStack, type Item, type TabDef, type Dest, newId, cloneItem, allItems, clampSpan, clampHeight } from "./items";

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
