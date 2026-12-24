/**
 * Navball geometry. World directions use the local horizon frame (North, East, Up); the ball is drawn the way
 * KSP's navball is: the point at the centre is where the nose points, screen-right is the vessel's right,
 * screen-up is the vessel's top. Angles are degrees.
 */
export type Vec3 = [number, number, number];

const RAD = Math.PI / 180;

export interface Basis {
  /** Nose direction. */
  f: Vec3;
  /** Vessel right (starboard). */
  r: Vec3;
  /** Vessel top (cockpit "up"). */
  t: Vec3;
}

/** Vessel axes in the (N, E, U) frame. Positive roll is right wing down. */
export function attitudeBasis(heading: number, pitch: number, roll: number): Basis {
  const h = heading * RAD, p = pitch * RAD, q = roll * RAD;
  const ch = Math.cos(h), sh = Math.sin(h), cp = Math.cos(p), sp = Math.sin(p);
  const f: Vec3 = [cp * ch, cp * sh, sp];
  const t0: Vec3 = [-sp * ch, -sp * sh, cp];
  const r0: Vec3 = [-sh, ch, 0]; // t0 × f
  const cq = Math.cos(q), sq = Math.sin(q);
  const t: Vec3 = [t0[0] * cq + r0[0] * sq, t0[1] * cq + r0[1] * sq, t0[2] * cq + r0[2] * sq];
  const r: Vec3 = [r0[0] * cq - t0[0] * sq, r0[1] * cq - t0[1] * sq, r0[2] * cq - t0[2] * sq];
  return { f, r, t };
}

/** Unit direction for a point on the sky sphere at (latitude = pitch above horizon, longitude = compass heading). */
export function dirFromLatLon(lat: number, lon: number): Vec3 {
  const a = lat * RAD, b = lon * RAD;
  return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)];
}

/** Screen coordinates on the unit ball (x right, y up) and depth z (> 0 = facing the viewer). */
export function project(b: Basis, d: Vec3): { x: number; y: number; z: number } {
  return { x: dot(d, b.r), y: dot(d, b.t), z: dot(d, b.f) };
}

/** World direction under a point of the ball's visible face (x, y in the unit disc, y up). */
export function unproject(b: Basis, x: number, y: number): Vec3 {
  const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
  return [b.f[0] * z + b.r[0] * x + b.t[0] * y, b.f[1] * z + b.r[1] * x + b.t[1] * y, b.f[2] * z + b.r[2] * x + b.t[2] * y];
}

export function latLon(d: Vec3): { lat: number; lon: number } {
  return { lat: Math.asin(Math.max(-1, Math.min(1, d[2]))) / RAD, lon: ((Math.atan2(d[1], d[0]) / RAD) + 360) % 360 };
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/** Shortest signed difference b - a between two angles, in (-180, 180]. */
export function angleDelta(a: number, b: number): number {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

// ---------- Telemachus attitude convention ----------

/**
 * Telemachus's n.roll is Unity's eulerAngles.z of the vessel in its surface frame: positive = right wing UP
 * (left wing down). attitudeBasis() wants positive = right wing down, so negate at the boundary.
 */
export function basisFromTelemachus(heading: number, pitch: number, telemachusRoll: number): Basis {
  return attitudeBasis(heading, pitch, -telemachusRoll);
}

// ---------- orbit-frame vectors → navball markers ----------

export type MarkerKind = "prograde" | "retrograde" | "normal" | "antinormal" | "radialOut" | "radialIn" | "maneuver" | "target" | "antitarget";
export interface NavMarker {
  kind: MarkerKind;
  /** Unit direction in (N, E, U). */
  dir: Vec3;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: Vec3): Vec3 | null => {
  const l = len(a);
  return l > 1e-9 ? scale(a, 1 / l) : null;
};
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Local horizon axes inside KSP's orbit ("zup") frame, where `o.pos` / `o.vel` live: z is the body's spin
 * axis (north), and KSP computes inclination from cross(pos, vel).z, so a prograde (eastward) orbit has
 * cross(pos, vel).z > 0 — which makes cross(z, up) east in the same arithmetic.
 */
export function horizonAxes(pos: Vec3): { N: Vec3; E: Vec3; U: Vec3 } | null {
  const U = norm(pos);
  if (!U) return null;
  const Z: Vec3 = [0, 0, 1];
  const E = norm(cross(Z, U)) ?? [0, 1, 0]; // at a pole any horizontal axis will do
  const N = cross(U, E);
  return { N, E, U };
}

/** Express an orbit-frame vector in (N, E, U), normalised. */
export function toNEU(ax: { N: Vec3; E: Vec3; U: Vec3 }, v: Vec3): Vec3 | null {
  const d: Vec3 = [dot(v, ax.N), dot(v, ax.E), dot(v, ax.U)];
  return norm(d);
}

/** The next burn's marker, and the target's with its opposite, from directions in (N, E, U) of any length. */
export function aimMarkers(burn: Vec3 | null | undefined, target: Vec3 | null | undefined): NavMarker[] {
  const b = burn && norm(burn), t = target && norm(target);
  return [
    ...(t ? [{ kind: "target" as const, dir: t }, { kind: "antitarget" as const, dir: scale(t, -1) }] : []),
    ...(b ? [{ kind: "maneuver" as const, dir: b }] : []),
  ];
}

/** Velocity relative to the rotating surface: orbital velocity minus the ground's eastward motion. */
export function surfaceVelocity(pos: Vec3, vel: Vec3, rotationPeriod: number): Vec3 {
  const omega = (2 * Math.PI) / rotationPeriod;
  return sub(vel, scale(cross([0, 0, 1], pos), omega));
}

/**
 * The six KSP markers. Prograde/retrograde follow `mode` (surface or orbital velocity, as KSP's navball speed
 * mode does); normal and radial always come from the orbit, as in KSP.
 */
export function navMarkers(pos: Vec3, vel: Vec3, mode: "SRF" | "ORB", rotationPeriod?: number): NavMarker[] {
  const ax = horizonAxes(pos);
  if (!ax) return [];
  const out: NavMarker[] = [];
  const v = mode === "SRF" && rotationPeriod ? surfaceVelocity(pos, vel, rotationPeriod) : vel;
  if (len(v) > 0.5) {
    const p = toNEU(ax, v);
    if (p) out.push({ kind: "prograde", dir: p }, { kind: "retrograde", dir: scale(p, -1) });
  }
  const h = cross(pos, vel); // orbit normal (KSP's "normal" marker)
  const n = toNEU(ax, h);
  if (n) out.push({ kind: "normal", dir: n }, { kind: "antinormal", dir: scale(n, -1) });
  const radial = toNEU(ax, cross(vel, h)); // in the orbit plane, perpendicular to velocity, away from the body
  if (radial) out.push({ kind: "radialOut", dir: radial }, { kind: "radialIn", dir: scale(radial, -1) });
  return out;
}
