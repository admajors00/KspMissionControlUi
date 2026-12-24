import type { Item, TabDef } from "../../../shared/config/model";

/** Every panel id in these tabs, groups and stacks included. */
export function panelIds(tabs: readonly TabDef[]): Set<string> {
  const ids = new Set<string>();
  const walk = (items: readonly Item[]) => {
    for (const i of items) {
      if (i.kind === "panel") ids.add(i.id);
      else if (i.kind === "group") walk(i.items);
    }
  };
  for (const t of tabs) walk(t.items);
  return ids;
}

/**
 * Saved per-copy settings (`<prefix><panel id>` or `<prefix><panel id>:<module id>`, see copyKey) whose panel is in
 * none of these ids: what deleted panels left behind. A key is kept when any live id could have made it, so a live
 * panel's settings are never among them.
 */
export function orphanCopyKeys(keys: readonly string[], prefixes: readonly string[], live: ReadonlySet<string>): string[] {
  return keys.filter((key) => {
    const prefix = prefixes.find((p) => key.startsWith(p));
    if (!prefix) return false;
    const copy = key.slice(prefix.length);
    for (let at = copy.length; at > 0; at = copy.lastIndexOf(":", at - 1)) if (live.has(copy.slice(0, at))) return false;
    return true;
  });
}
