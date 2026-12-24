/** Meeting another craft: where the planned path comes closest to the target's orbit. */
import { defineService } from "../../app/services";
import { LastAnswer } from "../../core/lib/memo";
import type { OrbitState } from "../../../shared/domain/kepler";
import type { Vec3 } from "../../ui/navballMath";
import { type BurnVector, type NodeLeg, cross, dot, muOfState, norm, stateOf, sub, unit } from "./maneuver";
import { elementsAt } from "../../../shared/domain/orbit";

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

/** How many orbits ahead to look for a pass, when the first holds none. */
export const LOOKAHEAD_LAPS = 20;

/**
 * The closest the craft (on its orbit, then along its planned nodes) comes to the target within one lap after the
 * last node, or after now when there are none. Both must go round the same body.
 *
 * It's a real pass (the distance falls, then rises), not the edge of the window: craft drifting apart are nearest
 * "now", which says nothing. If that lap holds no pass, it looks a lap further each time, up to LOOKAHEAD_LAPS, and
 * gives the first lap's nearest pass. Undefined if there's none in reach.
 */
export function closestApproach(o: OrbitState, legs: readonly NodeLeg[], target: OrbitState, now: number): Approach | undefined {
  const after = legs.filter((l) => l.ut >= now);
  const last = after.at(-1);
  const lap = period(last?.after ?? o) ?? period(target);
  if (!lap) return undefined;
  const gap = (ut: number) => norm(sub(stateAtTime(orbitAtTime(o, after, ut), ut).r, stateAtTime(target, ut).r));

  // Sample lap by lap; a sample nearer than both its neighbours is a pass
  const STEPS = 720; // in the first window
  const times: number[] = [now];
  const gaps: number[] = [gap(now)];
  let best = -1;
  let from = now;
  for (let w = 0; w <= LOOKAHEAD_LAPS && best < 0; w++) {
    const to = w === 0 ? (last?.ut ?? now) + lap : from + lap;
    const steps = w === 0 ? STEPS : STEPS / 2;
    for (let i = 1; i <= steps; i++) {
      times.push(from + ((to - from) * i) / steps);
      gaps.push(gap(times.at(-1)!));
      const k = gaps.length - 2;
      // (a later pass must be clearly nearer to win: equal ones go to the sooner)
      if (k > 0 && gaps[k] <= gaps[k - 1] && gaps[k] < gaps[k + 1] && (best < 0 || gaps[k] < gaps[best] * (1 - 1e-6))) best = k;
    }
    from = to;
  }
  if (best < 0) return undefined;

  // Narrow it down between its neighbours (golden-section search)
  let lo = times[best - 1], hi = times[best + 1];
  const PHI = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 60 && hi - lo > 1e-3; i++) {
    const x = hi - PHI * (hi - lo), y = lo + PHI * (hi - lo);
    if (gap(x) < gap(y)) hi = y;
    else lo = x;
  }
  const ut = (lo + hi) / 2;
  const c = stateAtTime(orbitAtTime(o, after, ut), ut), t = stateAtTime(target, ut);
  return { ut, distance: norm(sub(c.r, t.r)), craft: c.r, target: t.r, speed: norm(sub(c.v, t.v)) };
}

/**
 * closestApproach for everyone who asks with the same orbits, nodes and time: the 3D map and each module showing a
 * `@target` field would otherwise each work it out (2–3 ms) on every telemetry update.
 */
export class SharedApproach {
  private readonly memo = new LastAnswer<Approach | undefined>();

  get(o: OrbitState, legs: readonly NodeLeg[], target: OrbitState, now: number): Approach | undefined {
    const key = JSON.stringify([o, legs.map((l) => [l.ut, l.after]), target, now]);
    return this.memo.get(key, () => closestApproach(o, legs, target, now));
  }
}

export const sharedApproach = defineService(() => new SharedApproach());
