/**
 * The craft's predicted path (trajectory.ts) placed on the 3D map: each patch round its own body, where that body is.
 * Pure.
 *
 * A patch round the craft's own body is drawn round where that body is now, as the orbit always was. A patch that is a
 * whole closed orbit round another body is drawn round where that body will be when the craft gets there. Any other
 * patch (a flyby, a fall) follows the body as it moves, so the line joins up with the patches either side.
 */
import { elementsAt, positionAt } from "../../../shared/domain/orbit";
import type { BodyInfo } from "../../core/links/types";
import { fmtDuration } from "../../ui/format";
import type { Vec3 } from "../../ui/navballMath";
import { add } from "./maneuver";
import { bodyAt } from "./systemMap";
import { type Patch, type Trajectory, nearestTime, patchPoints } from "./trajectory";

/** How far out an escape trajectory with nowhere to go is drawn, in the body's radius or the craft's distance. */
const ESCAPE_EXTENT = 4;

export interface FlightContext {
  bodies: readonly BodyInfo[];
  /** The body at the middle of the map. */
  centre: string;
  /** The body the craft goes round now, and where it is on the map (undefined: not on this map). */
  body: string;
  from?: Vec3;
  now: number;
  radiusOf: (body: string) => number;
  /** When the node being drawn up burns. */
  draftUt?: number;
}

export interface PlacedFlight {
  /** The current orbit's line when the craft leaves it (an SOI change or an impact): only the stretch it flies. */
  orbit?: Vec3[];
  /** Seconds the current orbit is flown for; Infinity when it goes all the way round. */
  leaves: number;
  /** What follows on the current path (no node burned yet). */
  coast: Vec3[][];
  /** Each patch after a node; `draft` after the node being drawn up. */
  plans: { path: Vec3[]; draft: boolean }[];
  nodes: { pos: Vec3; label: string; draft: boolean }[];
  /** Bodies where they'll be when the craft meets them. */
  ghosts: { pos: Vec3; radius: number; label: string }[];
  /** SOI changes, and impacts on other bodies. */
  changes: { pos: Vec3; label: string }[];
  notes: string[];
}

const ends = (p: Patch) => p.ends === "escape" || p.ends === "encounter" || p.ends === "impact";

export function placeFlight(f: Trajectory, c: FlightContext): PlacedFlight {
  const own = (p: Patch) => p.orbit.body === c.body;
  /** A whole closed orbit: drawn all round, like the orbits before. */
  const whole = (p: Patch) => p.orbit.ecc < 1 && (p.ends === "final" || p.ends === "node");
  /** Where the patch's body is on the map, for a point of it at `ut`. */
  const base = (p: Patch, ut: number) => (own(p) ? c.from : bodyAt(c.bodies, c.centre, p.orbit.body, whole(p) ? p.start : ut));
  const placeOn = (p: Patch, ut: number) => {
    const b = base(p, ut);
    if (!b) return undefined;
    const el = elementsAt(p.orbit, ut);
    return add(b, positionAt(el, el.ta));
  };
  const draw = (p: Patch): Vec3[] | undefined => {
    const first = positionAt(elementsAt(p.orbit, p.start), elementsAt(p.orbit, p.start).ta);
    const far = ESCAPE_EXTENT * Math.max(c.radiusOf(p.orbit.body), Math.hypot(...first));
    const out: Vec3[] = [];
    for (const q of patchPoints(whole(p) ? { ...p, end: Infinity } : p, far)) {
      const b = base(p, q.ut);
      if (!b) return undefined;
      out.push(add(b, q.pos));
    }
    return out;
  };
  const isDraft = (leg: number) => leg > 0 && c.draftUt !== undefined && f.nodes[leg - 1]?.ut === c.draftUt;
  const lines = (ps: Patch[]) => ps.flatMap((p) => {
    const path = draw(p);
    return path ? [path] : [];
  });

  const now = f.patches.filter((p) => p.leg === 0);
  const leaving = now[0] && ends(now[0]) ? now[0] : undefined;
  const later = f.patches.filter((p) => p.leg > 0);

  const ghosts: PlacedFlight["ghosts"] = [];
  const changes: PlacedFlight["changes"] = [];
  f.patches.forEach((p, i) => {
    if (!own(p) && p.orbit.body !== c.centre) {
      const ut = whole(p) ? p.start : nearestTime(p);
      const pos = bodyAt(c.bodies, c.centre, p.orbit.body, ut);
      if (pos) ghosts.push({ pos, radius: c.radiusOf(p.orbit.body), label: `${p.orbit.body.toUpperCase()} T+${fmtDuration(ut - c.now)}` });
    }
    const next = f.patches[i + 1];
    // placed on the patch it ends, or (when that body isn't on this map) on the one it starts
    const pos = ends(p) && (p.ends !== "impact" || !own(p)) ? (placeOn(p, p.end) ?? (next && placeOn(next, next.start))) : undefined;
    if (pos) changes.push({ pos, label: p.ends === "impact" ? "IMPACT" : `SOI ${next?.orbit.body.toUpperCase() ?? ""}`.trim() });
  });

  const say = (p: Patch | undefined, before: string) => {
    if (!p) return "";
    const next = f.patches[f.patches.indexOf(p) + 1];
    const when = fmtDuration(p.end - c.now);
    if (p.ends === "encounter") return `${before}ENTERS ${next.orbit.body.toUpperCase()} SOI IN ${when}`;
    if (p.ends === "escape") return `${before}LEAVES ${p.orbit.body.toUpperCase()} SOI IN ${when}`;
    return own(p) ? "" : `${before}IMPACT ON ${p.orbit.body.toUpperCase()} IN ${when}`;
  };

  return {
    orbit: leaving && draw(leaving),
    leaves: leaving ? leaving.end - c.now : Infinity,
    coast: lines(now.slice(1)),
    plans: later.flatMap((p) => {
      const path = draw(p);
      return path ? [{ path, draft: isDraft(p.leg) }] : [];
    }),
    nodes: f.nodes.flatMap((n) => {
      const p = f.patches.find((x) => x.leg === n.leg - 1 && x.ends === "node" && x.end === n.ut);
      const pos = p && placeOn(p, n.ut);
      return pos ? [{ pos, label: isDraft(n.leg) ? "DRAFT" : "NODE", draft: isDraft(n.leg) }] : [];
    }),
    ghosts,
    changes,
    notes: [say(now.find(ends), ""), say(later.find(ends), "PLAN: ")].filter(Boolean),
  };
}
