/**
 * Orbit geometry from orbital elements, and the track an orbit draws on its turning body. Positions are metres from
 * the body's centre in an inertial, right-handed frame with z along the spin axis; the body turns under it. Angles
 * are degrees, as Telemachus reports them.
 */
import { type OrbitState, meanAnomaly, trueAnomaly } from "./kepler";

export type Vec3 = [number, number, number];

const RAD = Math.PI / 180;
/** How far round an escape trajectory is drawn, as a multiple of the larger of the body's and the craft's radius. */
const ESCAPE_EXTENT = 4;

export interface Elements {
  /** Semi-major axis (m); negative on an escape trajectory. */
  sma: number;
  ecc: number;
  inc: number;
  lan: number;
  argPe: number;
  /** True anomaly. */
  ta: number;
}

/** The elements, if they describe an orbit that can be drawn. */
export function orbitOf(o: { [K in keyof Elements]?: number }): Elements | undefined {
  const { sma, ecc, inc, lan, argPe, ta } = o;
  if (![sma, ecc, inc, lan, argPe, ta].every((v) => typeof v === "number" && Number.isFinite(v))) return undefined;
  const el = { sma, ecc, inc, lan, argPe, ta } as Elements;
  return el.ecc >= 0 && semiLatus(el) > 1 ? el : undefined;
}

/** An orbit's elements at a moment. */
export function elementsAt(o: OrbitState, ut: number): Elements {
  const { sma, ecc, inc, lan, argPe } = o;
  return { sma, ecc, inc, lan, argPe, ta: trueAnomaly(ecc, o.m0 + (ut - o.ut) * o.motion) };
}

const semiLatus = (o: Elements) => o.sma * (1 - o.ecc * o.ecc);
/** -180..180 */
export const wrap180 = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

export function radiusAt(o: Elements, ta: number): number {
  return semiLatus(o) / (1 + o.ecc * Math.cos(ta * RAD));
}

export function positionAt(o: Elements, ta: number): Vec3 {
  const r = radiusAt(o, ta);
  const u = (o.argPe + ta) * RAD, i = o.inc * RAD, n = o.lan * RAD;
  const cu = Math.cos(u), su = Math.sin(u), ci = Math.cos(i), cn = Math.cos(n), sn = Math.sin(n);
  return [r * (cn * cu - sn * su * ci), r * (sn * cu + cn * su * ci), r * su * Math.sin(i)];
}

const lonOf = (p: Vec3) => Math.atan2(p[1], p[0]) / RAD;
const latOf = (p: Vec3) => Math.atan2(p[2], Math.hypot(p[0], p[1])) / RAD;

/** How far the body has turned: the inertial longitude of its prime meridian, from where the craft is over it. */
export function spinOf(o: Elements, craftLon: number): number {
  return wrap180(lonOf(positionAt(o, o.ta)) - craftLon);
}

/** The orbit's line: a closed ellipse, or the part of an escape trajectory near the body. */
export function orbitPath(o: Elements, bodyRadius: number, steps = 240): Vec3[] {
  let limit = 180;
  if (o.ecc >= 1) {
    const far = ESCAPE_EXTENT * Math.max(bodyRadius, radiusAt(o, o.ta));
    limit = Math.acos(Math.max(-1, Math.min(1, (semiLatus(o) / far - 1) / o.ecc))) / RAD;
  }
  return Array.from({ length: steps + 1 }, (_, i) => positionAt(o, -limit + (2 * limit * i) / steps));
}

/** Mean motion (degrees/s) from the craft's orbital speed, which needs no table of the bodies' gravity. */
export function meanMotion(o: Elements, speed: number): number | undefined {
  const mu = (speed * speed) / (2 / radiusAt(o, o.ta) - 1 / o.sma);
  const n = Math.sqrt(mu / Math.abs(o.sma) ** 3) / RAD;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

export interface TrackPoint {
  lat: number;
  lon: number;
  /** Seconds from now. */
  t: number;
  /** Which orbit from now: 0 is the current one. */
  lap: number;
}
export interface GroundTrack {
  points: TrackPoint[];
  /** The track ends because the craft meets the surface (ignoring drag); its last point is where. */
  impact: boolean;
}

/** Height of the surface (metres above sea level; the sea counts as 0) at a point. */
export type HeightAt = (lat: number, lon: number) => number;

/**
 * The path the craft will draw on the turning surface over the next `orbits` laps, if it just coasts. It stops at the
 * surface, on the way out of an escape trajectory, and after two turns of the body (past that it's only a tangle).
 * The surface is at sea level unless `heightAt` says how high the ground is.
 */
export function groundTrack(
  o: Elements,
  opts: { orbits: number; craftLon: number; bodyRadius: number; rotation: number; motion: number; heightAt?: HeightAt },
): GroundTrack {
  const { orbits, craftLon, bodyRadius, rotation, motion, heightAt } = opts;
  const STEP = 2; // degrees of true anomaly
  const MAX_TURN = 4; // degrees the body may turn between points
  const spinRate = 360 / rotation;
  const spin = spinOf(o, craftLon);
  const m0 = meanAnomaly(o.ecc, o.ta);
  const asymptote = o.ecc >= 1 ? Math.acos(-1 / o.ecc) / RAD : Infinity;
  const far = ESCAPE_EXTENT * Math.max(bodyRadius, radiusAt(o, o.ta));
  const start = o.ecc >= 1 ? wrap180(o.ta) : o.ta;
  const timeAt = (ta: number) => (meanAnomaly(o.ecc, ta) - (o.ecc >= 1 ? meanAnomaly(o.ecc, start) : m0)) / motion;

  const pointAt = (at: number): TrackPoint => {
    const t = timeAt(at);
    const p = positionAt(o, at);
    return { lat: latOf(p), lon: wrap180(lonOf(p) - spin - t * spinRate), t, lap: Math.min(orbits - 1, Math.floor((at - start) / 360)) };
  };
  /** How far above the ground the craft is there (m). */
  const clearance = (at: number, pt: TrackPoint) => radiusAt(o, at) - bodyRadius - (heightAt ? heightAt(pt.lat, pt.lon) : 0);
  /** Where between two points the craft meets the ground, by halving the gap. */
  const landing = (above: number, below: number): TrackPoint => {
    for (let i = 0; i < 20; i++) {
      const mid = (above + below) / 2;
      if (clearance(mid, pointAt(mid)) > 0) above = mid;
      else below = mid;
    }
    return pointAt(below);
  };

  const points: TrackPoint[] = [];
  const end = start + orbits * 360;
  let before = start; // true anomaly of the last point
  let prev = start;
  for (let ta = start; ; ta = Math.min(end, ta + STEP)) {
    if (ta >= asymptote) break;
    const turned = (timeAt(ta) - timeAt(prev)) * spinRate;
    const parts = Math.max(1, Math.min(60, Math.ceil(turned / MAX_TURN)));
    for (let k = 1; k <= parts; k++) {
      const at = prev + ((ta - prev) * k) / parts;
      const pt = pointAt(at);
      const r = radiusAt(o, at);
      if (points.length && clearance(at, pt) <= 0) return { points: [...points, landing(before, at)], impact: true };
      if (pt.t * spinRate > 720 || (o.ecc >= 1 && at > 0 && r > far)) return { points, impact: false };
      points.push(pt);
      before = at;
    }
    if (ta >= end) break;
    prev = ta;
  }
  return { points, impact: false };
}

/** KSP's, kRPC's and the mock's words for a craft sitting on the ground or the sea. */
export const onGround = (situation: string) => /^(pre-?launch|landed|splash|standing by)/i.test(situation);

/**
 * A body's radius when nothing describes it: a point's distance from its centre less its altitude there, rounded to
 * three figures so it doesn't jitter as telemetry arrives. Undefined when that isn't positive.
 */
export function measuredRadius(fromCentre: number, altitude: number): number | undefined {
  const r = Number((fromCentre - altitude).toPrecision(3));
  return r > 0 ? r : undefined;
}

/** The note a map shows for the followed craft's path. */
export function orbitStatus(grounded: boolean, orbit: Elements | undefined): string {
  return grounded ? "ON THE SURFACE" : !orbit ? "NO ORBIT SOLUTION" : orbit.ecc >= 1 ? "ESCAPE TRAJECTORY" : `INC ${orbit.inc.toFixed(1)}°`;
}
