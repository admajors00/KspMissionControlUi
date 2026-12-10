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
