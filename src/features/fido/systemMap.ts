/** Where the bodies and craft of the map are, seen from whichever body is at its centre, and the map's saved choices. */
import type { OrbitState } from "../../../shared/domain/kepler";
import type { Vec3 } from "../../ui/navballMath";
import type { BodyInfo, CraftInfo } from "../../core/links/types";
import { elementsAt, orbitPath, positionAt } from "./orbit3d";

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** The centre body at the origin and everything that goes round it, directly or not (moons of its planets too). */
export function bodyPositions(bodies: readonly BodyInfo[], centre: string, ut: number): Map<string, Vec3> {
  const at = new Map<string, Vec3>([[centre, [0, 0, 0]]]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const { name, orbit } of bodies) {
      const parent = orbit && at.get(orbit.body);
      if (!parent || at.has(name)) continue;
      at.set(name, add(parent, place(orbit, ut)));
      grew = true;
    }
  }
  return at;
}

const place = (o: OrbitState, ut: number): Vec3 => {
  const el = elementsAt(o, ut);
  return positionAt(el, el.ta);
};

/** Something on an orbit, placed on the map. */
export interface Placed {
  pos: Vec3;
  path: Vec3[];
  /** What it goes round. */
  around: Vec3;
}

/** Null when what it goes round isn't on the map. */
export function placeOrbit(o: OrbitState, ut: number, at: Map<string, Vec3>, radiusOf: (body: string) => number): Placed | null {
  const around = at.get(o.body);
  if (!around) return null;
  return { around, pos: add(around, place(o, ut)), path: orbitPath(elementsAt(o, ut), radiusOf(o.body)).map((p) => add(around, p)) };
}

/** Bodies for the centre menu: each followed by its own moons, nearest first. */
export function bodyTree(bodies: readonly BodyInfo[]): { name: string; depth: number }[] {
  const out: { name: string; depth: number }[] = [];
  const visit = (parent: string | undefined, depth: number) => {
    for (const b of bodies.filter((x) => x.orbit?.body === parent).sort((x, y) => (x.orbit?.sma ?? 0) - (y.orbit?.sma ?? 0))) {
      if (out.some((x) => x.name === b.name)) continue;
      out.push({ name: b.name, depth });
      visit(b.name, depth + 1);
    }
  };
  visit(undefined, 0);
  return out;
}

/** How far a body has turned at `ut` (degrees). */
export function spinAt(b: BodyInfo | undefined, ut: number): number | undefined {
  if (!b?.spin) return undefined;
  return (b.spin.angle + (b.rotation ? ((ut - b.spin.ut) / b.rotation) * 360 : 0)) % 360;
}

export const onGround = (situation: string) => /^(pre-?launch|landed|splash|standing by)/i.test(situation);

// ---------- the operator's choices ----------

export interface SavedCraft {
  id: string;
  name: string;
}
export interface MapPrefs {
  /** Body at the centre; "" follows the craft in use. */
  centre: string;
  bodies: boolean;
  /** The craft this browser follows. */
  mine: boolean;
  craft: SavedCraft[];
}

export function parseMapPrefs(raw: unknown): MapPrefs {
  const v = (raw ?? {}) as Partial<MapPrefs>;
  const isCraft = (c: unknown): c is SavedCraft => typeof (c as SavedCraft | null)?.id === "string" && typeof (c as SavedCraft).name === "string";
  return {
    centre: typeof v.centre === "string" ? v.centre : "",
    bodies: v.bodies !== false,
    mine: v.mine !== false,
    craft: Array.isArray(v.craft) ? v.craft.filter(isCraft).map(({ id, name }) => ({ id, name })) : [],
  };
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

/** Show or hide one craft, keeping the choices that aren't flying at the moment. */
export function toggleCraft(saved: readonly SavedCraft[], list: readonly CraftInfo[], craft: CraftInfo): SavedCraft[] {
  const now = chosenCraft(saved, list);
  const next = now.includes(craft) ? now.filter((c) => c !== craft) : [...now, craft];
  const absent = saved.filter((s) => !list.some((c) => c.name === s.name));
  return [...next.map(({ id, name }) => ({ id, name })), ...absent];
}
