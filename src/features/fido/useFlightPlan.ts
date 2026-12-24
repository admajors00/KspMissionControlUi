import { useNamedTelemetry, useNumbers } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { asNumber, type TelemetryValue } from "../../core/api/protocol";
import { type BurnVector, type PlannedNode, muOf, stateAtUT } from "./maneuver";
import { measuredRadius, onGround, orbitOf } from "../../../shared/domain/orbit";
import { useOrbit } from "../../app/useOrbit";

/** The maneuver nodes Telemachus reports, earliest first, with their place in its list. */
export function parseNodes(raw: TelemetryValue | undefined): (PlannedNode & { index: number })[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Record<string, TelemetryValue>[]).flatMap((n, index) => {
    const ut = asNumber(n?.UT);
    const dv = Array.isArray(n?.deltaV) ? (n.deltaV as TelemetryValue[]).map((x) => asNumber(x) ?? 0) : [];
    return ut === undefined || dv.length !== 3 ? [] : [{ index, ut, dv: dv as BurnVector }];
  });
}

/**
 * The followed craft's orbit, its target's (when they go round the same body) and its maneuver nodes: what planning a
 * burn or a rendezvous needs. Orbits are placed at the current UT so they can be followed ahead.
 */
export function useFlightPlan() {
  const { body, ...raw } = useOrbit();
  const { now, speed, tAp, tPe, peA } = useNumbers({ now: K.ut, speed: K.orbitalVelocity, tAp: K.timeToAp, tPe: K.timeToPe, peA: K.PeA });
  const { situation, nodes: rawNodes, tarName, tarBody } = useNamedTelemetry({ situation: K.situation, nodes: K.nodes, tarName: K.tarName, tarBody: K.tarBody });
  const t = useNumbers({ sma: K.tarSma, ecc: K.tarEcc, inc: K.tarInc, lan: K.tarLan, argPe: K.tarArgPe, ta: K.tarTrueAnomaly });

  const el = orbitOf(raw);
  const mu = el && speed !== undefined ? muOf(el, speed) : undefined;
  const orbit = el && mu && now !== undefined ? stateAtUT(el, now, mu, body) : undefined;
  // The body's radius is what's left of the periapsis when its altitude is taken off
  const radius = el && peA !== undefined ? measuredRadius(el.sma * (1 - el.ecc), peA) : undefined;
  const grounded = typeof situation === "string" && onGround(situation);
  const inOrbit = !!orbit && !grounded && orbit.ecc < 1 && peA !== undefined && peA > 0;

  const name = typeof tarName === "string" && tarName ? tarName : undefined;
  const tEl = orbitOf(t);
  const sameBody = !!name && typeof tarBody === "string" && tarBody === body;
  const targetOrbit = name && sameBody && tEl && mu && now !== undefined ? stateAtUT(tEl, now, mu, body) : undefined;
  const targetInOrbit = !!targetOrbit && radius !== undefined && targetOrbit.ecc < 1 && targetOrbit.sma * (1 - targetOrbit.ecc) > radius;

  return {
    now,
    body,
    /** The body's radius (m). */
    radius,
    orbit,
    inOrbit,
    grounded,
    tAp,
    tPe,
    nodes: parseNodes(rawNodes),
    target: name ? { name, orbit: targetOrbit, inOrbit: targetInOrbit, sameBody } : undefined,
  };
}

export type FlightPlan = ReturnType<typeof useFlightPlan>;
