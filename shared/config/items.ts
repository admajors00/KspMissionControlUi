/** The layout's items and tabs, their limits, and small helpers that the edits and the validation share. */
import type { RoleDef } from "../ops/roles";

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

export const clampSpan = (n: number) => Math.max(MIN_SPAN, Math.min(MAX_SPAN, Math.round(Number(n) || MAX_SPAN)));
export const clampHeight = (n: number) => Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.round(Number(n) || MIN_HEIGHT)));
