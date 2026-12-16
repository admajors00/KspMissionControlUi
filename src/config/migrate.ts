import { CUSTOM_PREFIX, type Layouts } from "../state/layout";
import { type Item, type PanelItem, type TabDef, clampSpan } from "../../shared/config/model";

/**
 * Bring a saved v1 layout (per-station overrides: order, hidden, widths, edited data panels, added panels) onto
 * the v2 tabs. v1 keyed panels by title, which is what the default tabs use as item ids.
 */
export function migrateV1(v1: Layouts, base: TabDef[]): TabDef[] {
  return base.map((tab) => {
    const l = v1[tab.id];
    if (!l || !Object.keys(l).length) return structuredClone(tab);
    // v1 keys were titles, per station; a v2 id may carry a "<tab>:" prefix to stay unique across tabs
    const key = (id: string) => (id.startsWith(`${tab.id}:`) ? id.slice(tab.id.length + 1) : id);
    let items: Item[] = structuredClone(tab.items);
    items = items.map((it) => {
      if (it.kind !== "panel") return it;
      const next: PanelItem = { ...it };
      const span = l.spans?.[key(it.id)];
      if (span !== undefined) next.span = clampSpan(span);
      const d = l.data?.[key(it.id)];
      if (d && it.type === "data") {
        next.title = d.title;
        next.config = { ...next.config, fields: d.fields };
      }
      return next;
    });
    for (const c of l.custom ?? []) {
      items.push(
        c.kind === "camera"
          ? { id: CUSTOM_PREFIX + c.id, kind: "panel", type: "camera", span: clampSpan(c.span), title: c.title, ...(c.hazard ? { hazard: true } : {}), config: { feed: `custom-${c.id}` } }
          : { id: CUSTOM_PREFIX + c.id, kind: "panel", type: "data", span: clampSpan(c.span), title: c.title, ...(c.hazard ? { hazard: true } : {}), config: { fields: c.fields } },
      );
    }
    const hidden = new Set(l.hidden ?? []);
    items = items.filter((it) => !hidden.has(key(it.id)));
    if (l.order?.length) {
      const rank = (id: string) => {
        const i = l.order!.indexOf(key(id));
        return i < 0 ? Number.MAX_SAFE_INTEGER : i;
      };
      // stable: unknown items keep their place after the ordered ones
      items = items.map((it, i) => ({ it, i })).sort((a, b) => rank(a.it.id) - rank(b.it.id) || a.i - b.i).map((x) => x.it);
    }
    return { ...structuredClone(tab), items };
  });
}
