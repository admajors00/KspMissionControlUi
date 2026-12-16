/**
 * Manual flight control from the keyboard (and the GUIDO sliders): the pure part. FlightControl.ts sends it.
 *
 * Keys match KSP's defaults:
 *   W/S pitch down/up · A/D yaw left/right · Q/E roll left/right
 *   I/K translate down/up · J/L translate left/right · H/N translate forward/back
 *   Caps Lock = fine control (25 % rotation authority), like KSP.
 *
 * Signs follow KSP's FlightCtrlState: pitch +up, yaw +right, roll +right, X +left, Y +up, Z +backward.
 * Telemachus applies translation as on/off (-1, 0, 1) per axis.
 */
export interface Axes {
  pitch: number;
  yaw: number;
  roll: number;
  x: number;
  y: number;
  z: number;
}

export const ZERO: Axes = { pitch: 0, yaw: 0, roll: 0, x: 0, y: 0, z: 0 };

export const AXES = Object.keys(ZERO) as (keyof Axes)[];

/** Key → [axis, direction]. */
export const KEYMAP: Record<string, [keyof Axes, -1 | 1]> = {
  w: ["pitch", -1],
  s: ["pitch", 1],
  a: ["yaw", -1],
  d: ["yaw", 1],
  q: ["roll", -1],
  e: ["roll", 1],
  i: ["y", -1],
  k: ["y", 1],
  j: ["x", 1],
  l: ["x", -1],
  h: ["z", -1],
  n: ["z", 1],
};

const ROTATION: (keyof Axes)[] = ["pitch", "yaw", "roll"];
const FINE = 0.25;
/** Rotation input ramps toward the key target by this much per tick (KSP also eases key input). */
const RAMP = 0.34;

/** Key targets from held keys: each axis is the sum of its pressed directions. */
export function keyTargets(held: readonly string[], fine: boolean): Axes {
  const out = { ...ZERO };
  for (const k of held) {
    const m = KEYMAP[k];
    if (m) out[m[0]] += m[1];
  }
  for (const a of AXES) {
    out[a] = Math.max(-1, Math.min(1, out[a]));
    if (fine && ROTATION.includes(a)) out[a] *= FINE;
  }
  return out;
}

/** One ramp step from the current output toward the target (translation is on/off, so it doesn't ramp). */
export function stepToward(cur: Axes, target: Axes): Axes {
  const out = { ...target };
  for (const a of ROTATION) {
    const d = target[a] - cur[a];
    out[a] = Math.abs(d) <= RAMP ? target[a] : cur[a] + Math.sign(d) * RAMP;
  }
  return out;
}

export const isZero = (a: Axes) => (Object.values(a) as number[]).every((v) => Math.abs(v) < 1e-3);
