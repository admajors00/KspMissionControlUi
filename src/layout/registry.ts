import type { PanelItem } from "../../shared/config/model";
import { CATEGORIES, type PanelTypeDef } from "../app/panel";
import { FEATURES } from "../features/index";

/** Every panel type that can go on any tab, from the features, in the order the palette lists them. */
export const PANEL_TYPES: ReadonlyMap<string, PanelTypeDef> = byType(FEATURES.flatMap((f) => f.panels ?? []));

function byType(defs: PanelTypeDef[]): Map<string, PanelTypeDef> {
  const rank = (d: PanelTypeDef) => CATEGORIES.indexOf(d.category);
  const out = new Map<string, PanelTypeDef>();
  for (const d of [...defs].sort((a, b) => rank(a) - rank(b))) {
    if (out.has(d.type)) throw new Error(`Two features have a panel type "${d.type}"`);
    out.set(d.type, d);
  }
  return out;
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
