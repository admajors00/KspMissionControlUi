/**
 * Where the next burn and the target are, worked out from orbits: for when kRPC isn't there to say (it measures both in
 * the game). The orbits must have been read at the same moment. Don't mix in
 * `o.pos` or `o.vel`: KSP gives those in axes turned about the spin axis from the ones the elements are measured in.
 */
import type { OrbitState } from "../../../shared/domain/kepler";
import { type Elements, elementsAt, positionAt } from "../../../shared/domain/orbit";
import { type BurnVector, burnDirection, muOfState, stateOf, sub } from "../../../shared/domain/state";
import { horizonAxes, toNEU, type Vec3 } from "../../ui/navballMath";

/** The direction in (N, E, U) at the craft of something else on an orbit round the same body. */
export function targetDirection(craft: Elements, target: Elements): Vec3 | null {
  const from = positionAt(craft, craft.ta);
  const ax = horizonAxes(from);
  return ax && toNEU(ax, sub(positionAt(target, target.ta), from));
}

/**
 * The direction in (N, E, U) at the craft, at `now`, of the earliest node's burn. The burn's own axes are the orbit's at
 * the node; the direction they give stays fixed in space until then. A node whose time has passed still counts: KSP
 * keeps it, and the burn goes on past it.
 */
export function burnAim(orbit: OrbitState, nodes: readonly { ut: number; dv: BurnVector }[], now: number): Vec3 | null {
  if (!nodes.length) return null;
  const next = nodes.reduce((a, b) => (b.ut < a.ut ? b : a));
  const here = elementsAt(orbit, now);
  const ax = horizonAxes(positionAt(here, here.ta));
  return ax && toNEU(ax, burnDirection(stateOf(elementsAt(orbit, next.ut), muOfState(orbit)), next.dv));
}
