/**
 * Burns and orbits as vectors: where a craft is and how fast it goes at any time, what a maneuver node's Δv makes of
 * its orbit, and when it crosses another orbit's plane. Same frame and units as orbit3d.ts (metres, degrees, z along
 * the body's spin axis).
 */
import { type OrbitState, meanAnomaly } from "../../../shared/domain/kepler";
import { type Elements, elementsAt } from "../../../shared/domain/orbit";
import { type BurnVector, type State, add, axes, burnDirection, cross, dot, muOfState, norm, scale, stateAtUT, stateOf, sub, unit } from "../../../shared/domain/state";
import type { Vec3 } from "../../ui/navballMath";

export { type BurnVector, type State, add, burnDirection, cross, dot, muOf, muOfState, norm, scale, stateAtUT, stateOf, sub, unit } from "../../../shared/domain/state";

const RAD = Math.PI / 180;

/** The direction of the orbit's angular momentum: "normal" on the navball. */
export function orbitNormal(o: Pick<Elements, "inc" | "lan">): Vec3 {
  const si = Math.sin(o.inc * RAD);
  return [si * Math.sin(o.lan * RAD), -si * Math.cos(o.lan * RAD), Math.cos(o.inc * RAD)];
}

/** The orbit through a position and velocity. Circular and equatorial orbits count angles from the x axis. */
export function elementsOf({ r, v }: State, mu: number): Elements {
  const h = cross(r, v);
  const hn = norm(h), rn = norm(r), v2 = dot(v, v);
  const hu = scale(h, 1 / hn);
  const e = scale(sub(scale(r, v2 - mu / rn), scale(v, dot(r, v))), 1 / mu);
  const ecc = norm(e);
  const sma = 1 / (2 / rn - v2 / mu);
  const inc = Math.atan2(Math.hypot(h[0], h[1]), h[2]) / RAD;
  const tilted = Math.hypot(h[0], h[1]) > 1e-9 * hn;
  const node: Vec3 = tilted ? unit([-h[1], h[0], 0]) : [1, 0, 0];
  const lan = tilted ? Math.atan2(node[1], node[0]) / RAD : 0;
  const angle = (from: Vec3, to: Vec3) => Math.atan2(dot(cross(from, to), hu), dot(from, to)) / RAD;
  const round = ecc > 1e-9;
  const argPe = round ? angle(node, e) : 0;
  const ta = angle(round ? e : node, r);
  return { sma, ecc, inc, lan: (lan + 360) % 360, argPe: (argPe + 360) % 360, ta };
}

// ---------- maneuver nodes ----------

/** The orbit after an instant burn at `ut`. */
export function afterBurn(o: OrbitState, ut: number, dv: BurnVector): OrbitState {
  const mu = muOfState(o);
  const s = stateOf(elementsAt(o, ut), mu);
  return stateAtUT(elementsOf({ r: s.r, v: add(s.v, burnDirection(s, dv)) }, mu), ut, mu, o.body);
}

export interface PlannedNode {
  ut: number;
  dv: BurnVector;
}
export interface NodeLeg {
  ut: number;
  /** Where the burn happens. */
  pos: Vec3;
  /** The orbit from there on. */
  after: OrbitState;
}

/** The orbits the nodes make one after another, earliest first. Nodes already past are left out. */
export function planLegs(o: OrbitState, nodes: readonly PlannedNode[], now: number): NodeLeg[] {
  const legs: NodeLeg[] = [];
  let cur = o;
  for (const n of [...nodes].sort((a, b) => a.ut - b.ut)) {
    if (n.ut < now || !Number.isFinite(n.ut)) continue;
    const s = stateOf(elementsAt(cur, n.ut), muOfState(cur));
    cur = afterBurn(cur, n.ut, n.dv);
    legs.push({ ut: n.ut, pos: s.r, after: cur });
  }
  return legs;
}

/** Periapsis and apoapsis altitudes (m) of an orbit round a body of `radius`; apoapsis is Infinity on an escape. */
export function apsides(o: Pick<Elements, "sma" | "ecc">, radius: number): { pe: number; ap: number } {
  return { pe: o.sma * (1 - o.ecc) - radius, ap: o.ecc < 1 ? o.sma * (1 + o.ecc) - radius : Infinity };
}

// ---------- when ----------

/** Seconds from `ut` until the orbit next reaches a true anomaly (closed orbits only). */
export function timeToAnomaly(o: OrbitState, ut: number, ta: number): number | undefined {
  if (o.ecc >= 1 || !(o.motion > 0)) return undefined;
  const now = o.m0 + (ut - o.ut) * o.motion;
  const ahead = (((meanAnomaly(o.ecc, ta) - now) % 360) + 360) % 360;
  return ahead / o.motion;
}

/** The angle between two orbits' planes (degrees). */
export function relativeInclination(a: Pick<Elements, "inc" | "lan">, b: Pick<Elements, "inc" | "lan">): number {
  return Math.acos(Math.max(-1, Math.min(1, dot(orbitNormal(a), orbitNormal(b))))) / RAD;
}

/**
 * Where the orbit crosses the target's plane, as true anomalies: at the ascending node it rises through the plane
 * (toward the target's normal side). Undefined when the planes are the same.
 */
export function relativeNodes(o: Elements, target: Pick<Elements, "inc" | "lan">): { an: number; dn: number } | undefined {
  const line = cross(orbitNormal(target), orbitNormal(o));
  if (norm(line) < 1e-6) return undefined;
  const { P, Q } = axes(o);
  const an = Math.atan2(dot(line, Q), dot(line, P)) / RAD;
  return { an, dn: an + 180 };
}
