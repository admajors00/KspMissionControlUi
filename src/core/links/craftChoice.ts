/** A saved choice of craft (which ones a map shows), kept by id and name because ids last only while the game runs. */
import type { CraftInfo } from "./types";

export interface SavedCraft {
  id: string;
  name: string;
}

/** Saved craft read back from storage: anything that isn't one is dropped. */
export function parseSavedCraft(raw: unknown): SavedCraft[] {
  const isCraft = (c: unknown): c is SavedCraft => typeof (c as SavedCraft | null)?.id === "string" && typeof (c as SavedCraft).name === "string";
  return Array.isArray(raw) ? raw.filter(isCraft).map(({ id, name }) => ({ id, name })) : [];
}

/**
 * The chosen craft among those that exist now. Ids last only as long as the game runs, so a choice whose id is gone
 * (or now means another craft) is found again by name.
 */
export function chosenCraft<C extends SavedCraft>(saved: readonly SavedCraft[], list: readonly C[]): C[] {
  const exact = (s: SavedCraft) => list.find((c) => c.id === s.id && c.name === s.name);
  const taken = new Set(saved.map(exact).filter((c) => c !== undefined));
  for (const s of saved) {
    if (exact(s)) continue;
    const again = list.find((c) => c.name === s.name && !taken.has(c));
    if (again) taken.add(again);
  }
  return list.filter((c) => taken.has(c));
}

/** Show or hide one craft, keeping the choices that aren't in the list at the moment. */
export function toggleCraft(saved: readonly SavedCraft[], list: readonly CraftInfo[], craft: CraftInfo): SavedCraft[] {
  const now = chosenCraft(saved, list);
  const next = now.includes(craft) ? now.filter((c) => c !== craft) : [...now, craft];
  const absent = saved.filter((s) => !list.some((c) => c.name === s.name));
  return [...next.map(({ id, name }) => ({ id, name })), ...absent];
}
