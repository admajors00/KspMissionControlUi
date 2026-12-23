/**
 * Burns and orbits as vectors: where a craft is and how fast it goes at any time, what a maneuver node's Δv makes of
 * its orbit, and when it crosses another orbit's plane. Same frame and units as orbit3d.ts (metres, degrees, z along
 * the body's spin axis).
 */
import { type OrbitState, meanAnomaly } from "../../../shared/domain/kepler";
import type { Vec3 } from "../../ui/navballMath";
import { type Elements, elementsAt } from "../../../shared/domain/orbit";

const RAD = Math.PI / 180;

// ---------- vectors ----------
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: Vec3): Vec3 => scale(a, 1 / (norm(a) || 1));

/** Position and velocity, from the body's centre. */
export interface State {
  r: Vec3;
  v: Vec3;
}

/** The orbit's axes: P toward periapsis, Q 90° on in the direction of motion. */
function axes(o: Pick<Elements, "inc" | "lan" | "argPe">): { P: Vec3; Q: Vec3 } {
  const ci = Math.cos(o.inc * RAD), si = Math.sin(o.inc * RAD);
  const cn = Math.cos(o.lan * RAD), sn = Math.sin(o.lan * RAD);
  const cw = Math.cos(o.argPe * RAD), sw = Math.sin(o.argPe * RAD);
  return {
    P: [cn * cw - sn * sw * ci, sn * cw + cn * sw * ci, sw * si],
    Q: [-cn * sw - sn * cw * ci, -sn * sw + cn * cw * ci, cw * si],
  };
}

/** The direction of the orbit's angular momentum: "normal" on the navball. */
export function orbitNormal(o: Pick<Elements, "inc" | "lan">): Vec3 {
  const si = Math.sin(o.inc * RAD);
  return [si * Math.sin(o.lan * RAD), -si * Math.cos(o.lan * RAD), Math.cos(o.inc * RAD)];
}

/** Where the craft is and how it moves, `mu` being the body's gravitational parameter (m³/s²). */
export function stateOf(o: Elements, mu: number): State {
  const p = o.sma * (1 - o.ecc * o.ecc);
  const c = Math.cos(o.ta * RAD), s = Math.sin(o.ta * RAD);
  const r = p / (1 + o.ecc * c);
  const k = Math.sqrt(mu / p);
  const { P, Q } = axes(o);
  return { r: add(scale(P, r * c), scale(Q, r * s)), v: add(scale(P, -k * s), scale(Q, k * (o.ecc + c))) };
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

/** The gravitational parameter (m³/s²), from an orbit and the speed along it. */
export function muOf(o: Elements, speed: number): number | undefined {
  const r = (o.sma * (1 - o.ecc * o.ecc)) / (1 + o.ecc * Math.cos(o.ta * RAD));
  const mu = (speed * speed) / (2 / r - 1 / o.sma);
  return Number.isFinite(mu) && mu > 0 ? mu : undefined;
}

/** An orbit with the moment it was seen, which places it at any other time. */
export function stateAtUT(o: Elements, ut: number, mu: number, body = ""): OrbitState {
  return { body, sma: o.sma, ecc: o.ecc, inc: o.inc, lan: o.lan, argPe: o.argPe, m0: meanAnomaly(o.ecc, o.ta), ut, motion: Math.sqrt(mu / Math.abs(o.sma) ** 3) / RAD };
}

/** The gravitational parameter of an orbit state, from its mean motion. */
export const muOfState = (o: OrbitState) => (o.motion * RAD) ** 2 * Math.abs(o.sma) ** 3;

// ---------- maneuver nodes ----------

/** A node's Δv as KSP holds it: radial out, normal, prograde (m/s). */
export type BurnVector = [number, number, number];

/** Δv in the frame of the craft's motion, turned into the map's frame. */
export function burnDirection(s: State, dv: BurnVector): Vec3 {
  const P = unit(s.v);
  const N = unit(cross(s.r, s.v));
  const R = cross(P, N);
  return add(add(scale(R, dv[0]), scale(N, dv[1])), scale(P, dv[2]));
}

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
