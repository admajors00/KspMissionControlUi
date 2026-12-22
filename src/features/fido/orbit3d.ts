/**
 * Orbit geometry for the 3D map. Positions are metres from the body's centre in an inertial, right-handed frame
 * with z along the spin axis; the body turns under it. Angles are degrees, as Telemachus reports them.
 */
import { type OrbitState, meanAnomaly, trueAnomaly } from "../../../shared/domain/kepler";
import { type Basis, type Vec3, dirFromLatLon } from "../../ui/navballMath";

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

export interface OrbitMark {
  label: "Ap" | "Pe" | "AN" | "DN";
  pos: Vec3;
}

/** Apsides, and where the orbit crosses the equator (when it's tilted enough to say). */
export function orbitMarks(o: Elements): OrbitMark[] {
  const marks: OrbitMark[] = [];
  const add = (label: OrbitMark["label"], ta: number) => {
    // an escape trajectory never reaches the points beyond its asymptotes
    if (1 + o.ecc * Math.cos(ta * RAD) > 0.05) marks.push({ label, pos: positionAt(o, ta) });
  };
  if (o.ecc > 0.001) add("Pe", 0);
  if (o.ecc > 0.001 && o.ecc < 1) add("Ap", 180);
  if (o.inc > 0.5 && o.inc < 179.5) {
    add("AN", -o.argPe);
    add("DN", 180 - o.argPe);
  }
  return marks;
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
  /** The track ends because the craft meets the surface (at sea level, ignoring drag). */
  impact: boolean;
}

/**
 * The path the craft will draw on the turning surface over the next `orbits` laps, if it just coasts. It stops at the
 * surface, on the way out of an escape trajectory, and after two turns of the body (past that it's only a tangle).
 */
export function groundTrack(
  o: Elements,
  opts: { orbits: number; craftLon: number; bodyRadius: number; rotation: number; motion: number },
): GroundTrack {
  const { orbits, craftLon, bodyRadius, rotation, motion } = opts;
  const STEP = 2; // degrees of true anomaly
  const MAX_TURN = 4; // degrees the body may turn between points
  const spinRate = 360 / rotation;
  const spin = spinOf(o, craftLon);
  const m0 = meanAnomaly(o.ecc, o.ta);
  const asymptote = o.ecc >= 1 ? Math.acos(-1 / o.ecc) / RAD : Infinity;
  const far = ESCAPE_EXTENT * Math.max(bodyRadius, radiusAt(o, o.ta));
  const start = o.ecc >= 1 ? wrap180(o.ta) : o.ta;
  const timeAt = (ta: number) => (meanAnomaly(o.ecc, ta) - (o.ecc >= 1 ? meanAnomaly(o.ecc, start) : m0)) / motion;

  const points: TrackPoint[] = [];
  const end = start + orbits * 360;
  let prev = start;
  for (let ta = start; ; ta = Math.min(end, ta + STEP)) {
    if (ta >= asymptote) break;
    const turned = (timeAt(ta) - timeAt(prev)) * spinRate;
    const parts = Math.max(1, Math.min(60, Math.ceil(turned / MAX_TURN)));
    for (let k = 1; k <= parts; k++) {
      const at = prev + ((ta - prev) * k) / parts;
      const t = timeAt(at);
      const r = radiusAt(o, at);
      if (points.length && r <= bodyRadius) return { points, impact: true };
      if (t * spinRate > 720 || (o.ecc >= 1 && at > 0 && r > far)) return { points, impact: false };
      const p = positionAt(o, at);
      points.push({ lat: latOf(p), lon: wrap180(lonOf(p) - spin - t * spinRate), t, lap: Math.min(orbits - 1, Math.floor((at - start) / 360)) });
    }
    if (ta >= end) break;
    prev = ta;
  }
  return { points, impact: false };
}

// ---------- viewing ----------

/** The viewer's axes, looking at the body's centre from above (azimuth, elevation). North stays up. */
export function cameraBasis(azimuth: number, elevation: number): Basis {
  const a = azimuth * RAD, e = elevation * RAD;
  return {
    f: [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)],
    r: [-Math.sin(a), Math.cos(a), 0],
    t: [-Math.sin(e) * Math.cos(a), -Math.sin(e) * Math.sin(a), Math.cos(e)],
  };
}

/** Is a point (viewer's axes, z toward the viewer) inside the body or behind it? */
export function isHidden(p: { x: number; y: number; z: number }, bodyRadius: number): boolean {
  const d2 = bodyRadius * bodyRadius - p.x * p.x - p.y * p.y;
  return d2 > 0 && p.z < Math.sqrt(d2) * 0.9999;
}

/** A point on (or `radius` from the centre over) the body's surface, with the body turned by `spin`. */
export function surfacePoint(lat: number, lon: number, spin: number, radius: number): Vec3 {
  const [x, y, z] = dirFromLatLon(lat, lon + spin);
  return [x * radius, y * radius, z * radius];
}

/** The radius the view must hold: the whole ellipse, or the craft's surroundings on an escape trajectory. */
export function viewExtent(o: Elements | undefined, bodyRadius: number): number {
  const near = bodyRadius * 1.25;
  if (!o) return near;
  return Math.max(near, o.ecc < 1 ? o.sma * (1 + o.ecc) : 1.5 * radiusAt(o, o.ta));
}
