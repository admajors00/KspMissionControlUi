import type { PanelItem } from "../../shared/config/model";
import type { ModuleTypeDef } from "../app/module";
import { CATEGORIES, type PanelTypeDef } from "../app/panel";
import type { SourceDef } from "../app/sources";
import { FEATURES } from "../features/index";

/** Every panel type that can go on any tab, from the features, in the order the palette lists them. */
export const PANEL_TYPES: ReadonlyMap<string, PanelTypeDef> = uniqueBy(
  sortByCategory(FEATURES.flatMap((f) => f.panels ?? [])),
  (p) => p.type,
  "panel type",
);

/** Every module type, in the order the module picker lists them (by category, then feature order). */
export const MODULE_TYPES: ReadonlyMap<string, ModuleTypeDef> = uniqueBy(
  sortByCategory(FEATURES.flatMap((f) => f.modules ?? [])),
  (m) => m.kind,
  "module type",
);

/** Every source of computed values, by id. */
export const SOURCES: ReadonlyMap<string, SourceDef> = uniqueBy(
  FEATURES.flatMap((f) => f.sources ?? []),
  (s) => s.id,
  "source",
);

function sortByCategory<T extends { category: (typeof CATEGORIES)[number] }>(defs: T[]): T[] {
  return [...defs].sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category));
}

function uniqueBy<T>(defs: T[], id: (d: T) => string, what: string): Map<string, T> {
  const out = new Map<string, T>();
  for (const d of defs) {
    if (out.has(id(d))) throw new Error(`Two features have a ${what} "${id(d)}"`);
    out.set(id(d), d);
  }
  return out;
}

export function moduleType(kind: string): ModuleTypeDef | undefined {
  return MODULE_TYPES.get(kind);
}

export function panelType(type: string): PanelTypeDef | undefined {
  return PANEL_TYPES.get(type);
}

/** The title shown on an item: its own, else its type's. */
export function titleOf(item: PanelItem): string {
  if (item.title) return item.title;
  const t = panelType(item.type);
  return t?.titleOf?.(item) ?? t?.title ?? item.type.toUpperCase();
}

export function hazardOf(item: PanelItem): boolean {
  return item.hazard ?? panelType(item.type)?.hazard ?? false;
}
