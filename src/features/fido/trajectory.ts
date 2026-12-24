/**
 * Where a craft goes from body to body: its orbit cut into patches at each change of sphere of influence (SOI), as KSP
 * itself predicts it, and at each maneuver node. Pure: only the orbits of the craft and the bodies go in.
 *
 * A body's SOI is worked out as KSP does: sma · (mu / parent's mu)^0.4. A patch about a body is in that body's frame
 * (metres from its centre, the frame of shared/domain/orbit.ts).
 */
import { type OrbitState, meanAnomaly } from "../../../shared/domain/kepler";
import { elementsAt, positionAt } from "../../../shared/domain/orbit";
import type { BodyInfo } from "../../core/links/types";
import type { Vec3 } from "../../ui/navballMath";
import { type PlannedNode, type State, add, afterBurn, elementsOf, muOfState, norm, stateAtUT, stateOf, sub } from "./maneuver";

/** How a patch ends: leaving its body's SOI, entering a moon's, hitting the surface, at a node, or not at all. */
export type PatchEnd = "escape" | "encounter" | "impact" | "node" | "final";

export interface Patch {
  orbit: OrbitState;
  start: number;
  /** For a final patch: one turn on a closed orbit, Infinity on an escape trajectory. */
  end: number;
  ends: PatchEnd;
  /** Which stretch of the plan it's on: 0 before the first node, n after the nth. */
  leg: number;
}

export interface Trajectory {
  patches: Patch[];
  /** The nodes the craft reaches, with the body it's round when it burns. */
  nodes: { ut: number; body: string; leg: number }[];
}

/** Patches a trajectory may have: KSP itself shows a handful. */
const MAX_PATCHES = 8;
/** Steps for all of a trajectory's searches, so a long plan can't stall a frame. */
const MAX_STEPS = 6000;
/** Steps a turn of a closed orbit gets at least, so nothing small is stepped over. */
const STEPS_PER_TURN = 90;

/** The bodies as gravity sees them. */
export class Gravity {
  private readonly byName = new Map<string, BodyInfo>();
  /** The body the craft goes round, whose mu its own orbit gives even when no link does. */
  constructor(bodies: readonly BodyInfo[], private readonly known: Record<string, number> = {}) {
    for (const b of bodies) this.byName.set(b.name, b);
  }

  body(name: string) {
    return this.byName.get(name);
  }

  /** Gravitational parameter (m³/s²): the link's, or what an orbit round the body says. */
  mu(name: string): number | undefined {
    const b = this.byName.get(name);
    if (b?.mu) return b.mu;
    if (this.known[name]) return this.known[name];
    for (const x of this.byName.values()) if (x.orbit?.body === name) return muOfState(x.orbit);
    return undefined;
  }

  /** Radius of the body's SOI (m); Infinity for the star, undefined when the body's gravity isn't known. */
  soi(name: string): number | undefined {
    const o = this.byName.get(name)?.orbit;
    if (!o) return Infinity;
    const mu = this.mu(name), parent = this.mu(o.body) ?? muOfState(o);
    return mu ? Math.abs(o.sma) * (mu / parent) ** 0.4 : undefined;
  }

  /** The moons (or planets) whose SOI the craft could enter, round a body. */
  children(name: string): { body: BodyInfo & { orbit: OrbitState }; soi: number }[] {
    return [...this.byName.values()].flatMap((b) => {
      const soi = b.orbit?.body === name ? this.soi(b.name) : undefined;
      return b.orbit && soi !== undefined && soi < Infinity ? [{ body: b as BodyInfo & { orbit: OrbitState }, soi }] : [];
    });
  }

  /** Where a body is and how it moves at `ut`, from the body it goes round. */
  stateOfBody(b: { orbit: OrbitState }, ut: number): State {
    return stateOf(elementsAt(b.orbit, ut), muOfState(b.orbit));
  }
}

const craftState = (o: OrbitState, ut: number): State => stateOf(elementsAt(o, ut), muOfState(o));
const period = (o: OrbitState) => 360 / o.motion;

interface Event {
  ut: number;
  kind: "escape" | "encounter" | "impact";
  /** The orbit after it (not for an impact). */
  next?: OrbitState;
}

/**
 * The first SOI change or impact on an orbit between two times, found by stepping no further than the craft could go
 * before it crossed a boundary, then halving the last step.
 */
function nextEvent(o: OrbitState, from: number, until: number, g: Gravity, budget: { steps: number }): Event | undefined {
  const mu = muOfState(o);
  const soi = g.soi(o.body) ?? Infinity;
  const surface = g.body(o.body)?.radius ?? 0;
  const moons = g.children(o.body);
  if (soi === Infinity && !moons.length && !surface) return undefined;

  /** How the craft stands against each boundary: below zero once it's crossed. */
  const margins = (ut: number) => {
    const s = craftState(o, ut);
    const r = norm(s.r);
    return {
      s,
      escape: soi - r,
      impact: r - surface,
      moons: moons.map((m) => {
        const b = g.stateOfBody(m.body, ut);
        return { d: norm(sub(s.r, b.r)) - m.soi, speed: norm(sub(s.v, b.v)) };
      }),
    };
  };
  type Margins = ReturnType<typeof margins>;
  /** Each boundary as a number: below zero once crossed. Index: impact, escape, then the moons. */
  const values = (m: Margins) => [m.impact, m.escape, ...m.moons.map((x) => x.d)];
  const kindOf = (i: number): Event["kind"] | number => (i === 0 ? "impact" : i === 1 ? "escape" : i - 2);

  const longest = o.ecc < 1 ? period(o) / STEPS_PER_TURN : Math.sqrt(Math.abs(o.sma) ** 3 / mu) / 20;
  const shortest = Math.max(1, longest / 200);
  let t = from;
  let m = margins(t);
  // A boundary counts once the craft has been inside it: just after an SOI change, rounding may leave it a few metres
  // the wrong side of the one it crossed
  const armed = values(m).map((v) => v > 0);
  while (t < until && budget.steps-- > 0) {
    const speed = norm(m.s.v);
    const ahead = Math.min(
      armed[0] ? m.impact / speed : Infinity,
      armed[1] ? m.escape / speed : Infinity,
      ...m.moons.map((x, i) => (armed[i + 2] ? x.d / (speed + x.speed) : Infinity)),
    );
    const t1 = Math.min(until, t + Math.max(shortest, Math.min(longest, ahead / 2)));
    const m1 = margins(t1);
    const now = values(m1);
    const hit = now.findIndex((v, i) => armed[i] && v < 0);
    if (hit >= 0) {
      let lo = t, hi = t1;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (values(margins(mid))[hit] < 0) hi = mid;
        else lo = mid;
      }
      return transition(o, hi, kindOf(hit), g, moons);
    }
    now.forEach((v, i) => (armed[i] ||= v > 0));
    t = t1;
    m = m1;
  }
  return undefined;
}

/** The orbit after an SOI change, in the new body's frame. */
function transition(o: OrbitState, ut: number, what: Event["kind"] | number, g: Gravity, moons: ReturnType<Gravity["children"]>): Event | undefined {
  if (what === "impact") return { ut, kind: "impact" };
  const s = craftState(o, ut);
  if (what === "escape") {
    const here = g.body(o.body);
    const parent = here?.orbit?.body;
    const mu = parent && g.mu(parent);
    if (!here?.orbit || !parent || !mu) return undefined;
    const b = g.stateOfBody(here as { orbit: OrbitState }, ut);
    return { ut, kind: "escape", next: stateAtUT(elementsOf({ r: add(s.r, b.r), v: add(s.v, b.v) }, mu), ut, mu, parent) };
  }
  const moon = moons[what as number].body;
  const mu = g.mu(moon.name)!;
  const b = g.stateOfBody(moon, ut);
  return { ut, kind: "encounter", next: stateAtUT(elementsOf({ r: sub(s.r, b.r), v: sub(s.v, b.v) }, mu), ut, mu, moon.name) };
}

/**
 * The craft's path from `now`, through each node in time order, cut at every SOI change. Nodes after an impact, or in
 * the past, are left out. With no bodies known it's the plain orbit and one patch per node.
 */
export function trajectory(o: OrbitState, now: number, nodes: readonly PlannedNode[], bodies: readonly BodyInfo[]): Trajectory {
  const g = new Gravity(bodies, { [o.body]: muOfState(o) });
  const budget = { steps: MAX_STEPS };
  const patches: Patch[] = [];
  const reached: Trajectory["nodes"] = [];
  const plan = nodes.filter((n) => Number.isFinite(n.ut) && n.ut >= now).sort((a, b) => a.ut - b.ut);
  let cur = o, t = now;
  for (let leg = 0; leg <= plan.length; leg++) {
    const node = plan[leg];
    const final = !node;
    // Without a node ahead, one turn of a closed orbit (KSP looks no further), or an escape until it leaves
    const until = node ? node.ut : cur.ecc < 1 ? t + period(cur) : Infinity;
    for (;;) {
      if (patches.length >= MAX_PATCHES) return { patches, nodes: reached };
      const ev = nextEvent(cur, t, until, g, budget);
      if (!ev?.next && ev?.kind !== "impact") {
        patches.push({ orbit: cur, start: t, end: final ? (cur.ecc < 1 ? t + period(cur) : Infinity) : until, ends: final ? "final" : "node", leg });
        break;
      }
      patches.push({ orbit: cur, start: t, end: ev.ut, ends: ev.kind, leg });
      if (ev.kind === "impact") return { patches, nodes: reached };
      cur = ev.next!;
      t = ev.ut;
    }
    if (final) break;
    reached.push({ ut: node.ut, body: cur.body, leg: leg + 1 });
    cur = afterBurn(cur, node.ut, node.dv);
    t = node.ut;
  }
  return { patches, nodes: reached };
}

/**
 * Points along the stretch of a patch that's flown, from its body's centre, with the time at each. A closed orbit flown
 * for a whole turn or more (or with no end) is the whole ellipse; an open one with no end runs out to `far`.
 */
export function patchPoints(p: Patch, far: number, steps = 160): { ut: number; pos: Vec3 }[] {
  const o = p.orbit;
  const at = (ut: number) => elementsAt(o, ut).ta;
  const from = at(p.start);
  let to: number;
  if (o.ecc < 1 && (p.end === Infinity || p.end - p.start >= period(o) - 1e-6)) to = from + 360;
  else if (p.end === Infinity) {
    const semiLatus = o.sma * (1 - o.ecc * o.ecc);
    to = Math.max(from, (Math.acos(Math.max(-1, Math.min(1, (semiLatus / far - 1) / o.ecc))) * 180) / Math.PI);
  } else {
    to = at(p.end);
    if (o.ecc < 1 && to < from) to += 360;
  }
  const m0 = meanAnomaly(o.ecc, from);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const ta = from + ((to - from) * i) / steps;
    const el = { ...o, ta };
    return { ut: p.start + (meanAnomaly(o.ecc, ta) - m0) / o.motion, pos: positionAt(el, ta) };
  });
}

/** When on the patch the craft is nearest its body (its periapsis, or the nearest end). */
export function nearestTime(p: Patch): number {
  const o = p.orbit;
  const end = p.end === Infinity ? p.start + (o.ecc < 1 ? period(o) : 0) : p.end;
  const m = o.m0 + (p.start - o.ut) * o.motion; // mean anomaly at the start
  if (o.ecc >= 1) return m >= 0 ? p.start : Math.min(end, p.start - m / o.motion);
  const toPe = (((-m % 360) + 360) % 360) / o.motion;
  return p.start + toPe <= end ? p.start + toPe : end;
}
