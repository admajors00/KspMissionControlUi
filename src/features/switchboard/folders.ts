import type { SwitchboardKind } from "../../../shared/ops/roles";
import { type PartInfo, partLabel } from "../../../shared/parts/types";

/**
 * Switchboard folders: parts grouped into collapsible folders, each operator's own arrangement.
 *
 * Every part starts in an automatic folder for its type (Batteries, Solar, Tanks…). The user can make their own folders,
 * rename, reorder and delete them, and move parts into them; a part moved into a custom folder leaves its automatic one.
 * Parts are remembered by their label (name tag, or the numbered title), since kRPC part ids change every session.
 */

export type SortKey = "vessel" | "name" | "level";

export interface CustomFolder {
  id: string;
  name: string;
}

export interface BoardLayout {
  sort: SortKey;
  /** User folders, shown first, in this order. */
  folders: CustomFolder[];
  /** Part label → custom folder id. */
  assign: Record<string, string>;
  /** Folder id (custom or "auto:<category>") → collapsed. */
  collapsed: Record<string, boolean>;
}

export const EMPTY_LAYOUT: BoardLayout = { sort: "vessel", folders: [], assign: {}, collapsed: {} };

export interface Folder {
  id: string;
  name: string;
  auto: boolean;
  parts: PartInfo[];
}

/** Automatic folders per board, in display order. A part goes into the first whose test it passes. */
const CATEGORIES: Record<SwitchboardKind, { id: string; name: string; test: (p: PartInfo) => boolean }[]> = {
  power: [
    { id: "solar", name: "SOLAR PANELS", test: (p) => !!p.solar },
    { id: "generators", name: "GENERATORS", test: (p) => !!p.converters?.length || (!!p.processes?.length && !hasAny(p, ["ElectricCharge"])) },
    { id: "batteries", name: "BATTERIES", test: (p) => hasAny(p, ["ElectricCharge"]) && !p.wheel },
    { id: "wheels", name: "REACTION WHEELS", test: (p) => !!p.wheel },
    { id: "lights", name: "LIGHTS", test: (p) => !!p.light },
    { id: "radiators", name: "RADIATORS", test: (p) => !!p.radiator },
  ],
  propellant: [
    { id: "engines", name: "ENGINES", test: (p) => !!p.engine },
    { id: "crossfeed", name: "CROSSFEED", test: (p) => !!p.crossfeed },
    { id: "tanks", name: "TANKS", test: () => true },
  ],
  comms: [
    { id: "deployable", name: "DEPLOYABLE ANTENNAS", test: (p) => !!p.antenna?.deployable },
    { id: "fixed", name: "FIXED ANTENNAS", test: () => true },
  ],
  life: [
    { id: "habitat", name: "HABITAT & PROCESSES", test: (p) => !!p.processes?.length },
    { id: "supplies", name: "SUPPLIES", test: () => true },
  ],
};

function hasAny(p: PartInfo, resources: string[]): boolean {
  return p.resources.some((r) => resources.includes(r.name) && r.max > 0);
}

export function categoryOf(kind: SwitchboardKind, p: PartInfo): { id: string; name: string } {
  const c = CATEGORIES[kind].find((x) => x.test(p));
  return c ? { id: `auto:${c.id}`, name: c.name } : { id: "auto:other", name: "OTHER" };
}

/** Lowest fill fraction of the board's resources in this part (1 when it holds none). */
export function level(p: PartInfo, resources: string[]): number {
  let min = 1;
  for (const r of p.resources) if (resources.includes(r.name) && r.max > 0) min = Math.min(min, r.amount / r.max);
  return min;
}

export function sortParts(parts: PartInfo[], sort: SortKey, resources: string[], hideLevels: boolean): PartInfo[] {
  if (sort === "vessel") return parts;
  const byName = (a: PartInfo, b: PartInfo) => partLabel(a).localeCompare(partLabel(b), undefined, { numeric: true });
  // Sorting by level on HARD would leak the levels the difficulty hides.
  if (sort === "name" || hideLevels) return [...parts].sort(byName);
  return [...parts].sort((a, b) => level(a, resources) - level(b, resources) || byName(a, b));
}

/** Folders to show: custom ones first (even when empty, so parts can be moved in), then non-empty automatic ones. */
export function buildFolders(kind: SwitchboardKind, parts: PartInfo[], layout: BoardLayout, resources: string[], hideLevels: boolean): Folder[] {
  const custom = new Map(layout.folders.map((f) => [f.id, { id: f.id, name: f.name, auto: false, parts: [] as PartInfo[] } as Folder]));
  const auto = new Map<string, Folder>();
  for (const p of sortParts(parts, layout.sort, resources, hideLevels)) {
    const mine = custom.get(layout.assign[partLabel(p)] ?? "");
    if (mine) {
      mine.parts.push(p);
      continue;
    }
    const c = categoryOf(kind, p);
    let f = auto.get(c.id);
    if (!f) auto.set(c.id, (f = { id: c.id, name: c.name, auto: true, parts: [] }));
    f.parts.push(p);
  }
  const order = [...CATEGORIES[kind].map((c) => `auto:${c.id}`), "auto:other"];
  return [...custom.values(), ...[...auto.values()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))];
}

// ---- layout edits (pure; the store persists the result) ----

let seq = 0;
export const newFolderId = () => `f${Date.now().toString(36)}${(seq++).toString(36)}`;

export const addFolder = (l: BoardLayout, name: string, id = newFolderId()): BoardLayout => ({ ...l, folders: [...l.folders, { id, name: name.trim() || "NEW FOLDER" }] });

export const renameFolder = (l: BoardLayout, id: string, name: string): BoardLayout => ({
  ...l,
  folders: l.folders.map((f) => (f.id === id ? { ...f, name: name.trim() || f.name } : f)),
});

/** Delete a custom folder; its parts go back to their automatic folders. */
export function removeFolder(l: BoardLayout, id: string): BoardLayout {
  const assign = Object.fromEntries(Object.entries(l.assign).filter(([, f]) => f !== id));
  const { [id]: _gone, ...collapsed } = l.collapsed;
  return { ...l, folders: l.folders.filter((f) => f.id !== id), assign, collapsed };
}

export function moveFolder(l: BoardLayout, id: string, by: -1 | 1): BoardLayout {
  const i = l.folders.findIndex((f) => f.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= l.folders.length) return l;
  const folders = [...l.folders];
  [folders[i], folders[j]] = [folders[j], folders[i]];
  return { ...l, folders };
}

/** Put a part into a custom folder, or back into its automatic one (any id that isn't a custom folder). */
export function assignPart(l: BoardLayout, label: string, folderId: string): BoardLayout {
  const assign = { ...l.assign };
  if (l.folders.some((f) => f.id === folderId)) assign[label] = folderId;
  else delete assign[label];
  return { ...l, assign };
}

export const toggleFolder = (l: BoardLayout, id: string): BoardLayout => ({ ...l, collapsed: { ...l.collapsed, [id]: !l.collapsed[id] } });

export const setAllCollapsed = (l: BoardLayout, ids: string[], collapsed: boolean): BoardLayout => ({
  ...l,
  collapsed: { ...l.collapsed, ...Object.fromEntries(ids.map((id) => [id, collapsed])) },
});

export const setSort = (l: BoardLayout, sort: SortKey): BoardLayout => ({ ...l, sort });
