/** Where something is along its orbit at a given time. Angles in degrees; eccentricity 1 and over is an escape orbit. */

const RAD = Math.PI / 180;

/** An orbit and where on it the craft or body was at one moment, which is enough to place it at any other. */
export interface OrbitState {
  /** The body it goes round. */
  body: string;
  /** Semi-major axis (m); negative on an escape trajectory. */
  sma: number;
  ecc: number;
  inc: number;
  lan: number;
  argPe: number;
  /** Mean anomaly at `ut`. */
  m0: number;
  /** Universal time of `m0`, seconds. */
  ut: number;
  /** Mean motion, degrees/s. */
  motion: number;
}

/** Mean anomaly. It keeps counting past 360 with `ta`, so differences are times. */
export function meanAnomaly(ecc: number, ta: number): number {
  if (ecc >= 1) {
    const h = 2 * Math.atanh(Math.sqrt((ecc - 1) / (ecc + 1)) * Math.tan((ta * RAD) / 2));
    return (ecc * Math.sinh(h) - h) / RAD;
  }
  const turns = Math.round(ta / 360);
  const half = ((ta - turns * 360) * RAD) / 2;
  const e = 2 * Math.atan2(Math.sqrt(1 - ecc) * Math.sin(half), Math.sqrt(1 + ecc) * Math.cos(half));
  return (e - ecc * Math.sin(e)) / RAD + turns * 360;
}

/** True anomaly (-180..180) from a mean anomaly: Kepler's equation, solved by bisection so no orbit can defeat it. */
export function trueAnomaly(ecc: number, m: number): number {
  const open = ecc >= 1;
  const target = open ? m * RAD : (m - 360 * Math.round(m / 360)) * RAD;
  const f = (e: number) => (open ? ecc * Math.sinh(e) - e : e - ecc * Math.sin(e));
  let hi = open ? 1 : Math.PI;
  while (open && f(hi) < Math.abs(target) && hi < 700) hi *= 2;
  let lo = 0;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < Math.abs(target)) lo = mid;
    else hi = mid;
  }
  const half = open
    ? Math.atan(Math.sqrt((ecc + 1) / (ecc - 1)) * Math.tanh(lo / 2))
    : Math.atan2(Math.sqrt(1 + ecc) * Math.sin(lo / 2), Math.sqrt(1 - ecc) * Math.cos(lo / 2));
  return (2 * half * Math.sign(target)) / RAD;
}
