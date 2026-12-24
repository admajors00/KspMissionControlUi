/** Validation of a layout read from a file, storage or an import. */
import { type Item, type TabDef, type UiConfig, newId, allItems, clampSpan, clampHeight } from "./items";
import { sanitizeRoles } from "../ops/roles";
import { tabIdFrom } from "./edits";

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
