/** Meeting another craft: where the planned path comes closest to the target's orbit. */
import type { OrbitState } from "../../../shared/domain/kepler";
import type { Vec3 } from "../../ui/navballMath";
import { type BurnVector, type NodeLeg, cross, dot, muOfState, norm, stateOf, sub, unit } from "./maneuver";
import { elementsAt } from "./orbit3d";

/** Where an orbit puts its craft at `ut`, and how fast it goes. */
export const stateAtTime = (o: OrbitState, ut: number) => stateOf(elementsAt(o, ut), muOfState(o));

/** The orbit the craft is on at `ut`: the current one, or the one the last node before then makes. */
export function orbitAtTime(o: OrbitState, legs: readonly NodeLeg[], ut: number): OrbitState {
  let cur = o;
  for (const l of legs) if (l.ut <= ut) cur = l.after;
  return cur;
}

/**
 * The craft's velocity relative to the target, in the craft's own axes as a maneuver node has them: X radial out,
 * Y normal, Z prograde (m/s). A node with the opposite Δv, burned now, would cancel it.
 */
export function relativeVelocity(craft: OrbitState, target: OrbitState, ut: number): BurnVector {
  const c = stateAtTime(craft, ut), t = stateAtTime(target, ut);
  const rel = sub(c.v, t.v);
  const P = unit(c.v), N = unit(cross(c.r, c.v));
  return [dot(rel, cross(P, N)), dot(rel, N), dot(rel, P)];
}

export interface Approach {
  ut: number;
  distance: number;
  /** Where each is then (from the body's centre). */
  craft: Vec3;
  target: Vec3;
  /** How fast they pass each other (m/s). */
  speed: number;
}

const period = (o: OrbitState) => (o.ecc < 1 && o.motion > 0 ? 360 / o.motion : undefined);

/**
 * The closest the craft (on its orbit, then along its planned nodes) comes to the target within one lap after the
 * last node, or after now when there are none. Both must go round the same body.
 */
export function closestApproach(o: OrbitState, legs: readonly NodeLeg[], target: OrbitState, now: number): Approach | undefined {
  const after = legs.filter((l) => l.ut >= now);
  const last = after.at(-1);
  const lap = period(last?.after ?? o) ?? period(target);
  if (!lap) return undefined;
  const end = (last?.ut ?? now) + lap;
  const gap = (ut: number) => norm(sub(stateAtTime(orbitAtTime(o, after, ut), ut).r, stateAtTime(target, ut).r));

  // Sample, then narrow down round the nearest sample (golden-section search)
  const STEPS = 720;
  const dt = (end - now) / STEPS;
  let best = 0, bestGap = Infinity;
  for (let i = 0; i <= STEPS; i++) {
    const g = gap(now + i * dt);
    if (g < bestGap) [best, bestGap] = [i, g];
  }
  let lo = now + Math.max(0, best - 1) * dt, hi = now + Math.min(STEPS, best + 1) * dt;
  const PHI = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 60 && hi - lo > 1e-3; i++) {
    const a = hi - PHI * (hi - lo), b = lo + PHI * (hi - lo);
    if (gap(a) < gap(b)) hi = b;
    else lo = a;
  }
  const ut = (lo + hi) / 2;
  const c = stateAtTime(orbitAtTime(o, after, ut), ut), t = stateAtTime(target, ut);
  return { ut, distance: norm(sub(c.r, t.r)), craft: c.r, target: t.r, speed: norm(sub(c.v, t.v)) };
}
