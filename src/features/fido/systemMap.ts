/** Where the bodies and craft of the map are, seen from whichever body is at its centre, and the map's saved choices. */
import type { OrbitState } from "../../../shared/domain/kepler";
import type { Vec3 } from "../../ui/navballMath";
import { elementsAt, orbitPath, positionAt } from "../../../shared/domain/orbit";
import { type SavedCraft, parseSavedCraft } from "../../core/links/craftChoice";
import type { BodyInfo } from "../../core/links/types";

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

/** Where one body is at `ut` on a map round `centre`; undefined when it isn't on that map (not round the centre). */
export function bodyAt(bodies: readonly BodyInfo[], centre: string, name: string, ut: number): Vec3 | undefined {
  let p: Vec3 = [0, 0, 0];
  for (let at = name, hops = 0; hops < 16; hops++) {
    if (at === centre) return p;
    const o = bodies.find((b) => b.name === at)?.orbit;
    if (!o) return undefined;
    p = add(p, place(o, ut));
    at = o.body;
  }
  return undefined;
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

// ---------- the operator's choices ----------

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
  return {
    centre: typeof v.centre === "string" ? v.centre : "",
    bodies: v.bodies !== false,
    mine: v.mine !== false,
    craft: parseSavedCraft(v.craft),
  };
}
