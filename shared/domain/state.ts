/**
 * Orbits as positions and velocities, and the direction of a maneuver node's burn. Same frame and units as orbit.ts
 * (metres, degrees, z along the body's spin axis).
 */
import { type OrbitState, meanAnomaly } from "./kepler";
import type { Elements, Vec3 } from "./orbit";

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
export function axes(o: Pick<Elements, "inc" | "lan" | "argPe">): { P: Vec3; Q: Vec3 } {
  const ci = Math.cos(o.inc * RAD), si = Math.sin(o.inc * RAD);
  const cn = Math.cos(o.lan * RAD), sn = Math.sin(o.lan * RAD);
  const cw = Math.cos(o.argPe * RAD), sw = Math.sin(o.argPe * RAD);
  return {
    P: [cn * cw - sn * sw * ci, sn * cw + cn * sw * ci, sw * si],
    Q: [-cn * sw - sn * cw * ci, -sn * sw + cn * cw * ci, cw * si],
  };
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

/** A node's Δv as KSP holds it: radial out, normal, prograde (m/s). */
export type BurnVector = [number, number, number];

/** Δv in the frame of the craft's motion, turned into the map's frame. */
export function burnDirection(s: State, dv: BurnVector): Vec3 {
  const P = unit(s.v);
  const N = unit(cross(s.r, s.v));
  const R = cross(P, N);
  return add(add(scale(R, dv[0]), scale(N, dv[1])), scale(P, dv[2]));
}
