import { orbitOf } from "../../../shared/domain/orbit";
import { muOf, stateAtUT } from "../../../shared/domain/state";
import { useNamedTelemetry, useNumbers } from "../../app/hooks";
import { useOrbit } from "../../app/useOrbit";
import { K } from "../../core/api/keys";
import { parseNodes } from "../../core/api/nodes";
import { aimMarkers, type NavMarker, type Vec3 } from "../../ui/navballMath";
import { burnAim, targetDirection } from "./aim";
import { vec } from "./useNavMarkers";

/**
 * Markers for the next maneuver node's burn and for the target. kRPC measures both in the game; without it they come
 * from the orbits Telemachus reports, which only places a target going round the craft's own body, or that body itself.
 */
export function useAimMarkers(): NavMarker[] {
  const { nodeBurn, tarOffset, nodes, tarName, tarType, tarBody } = useNamedTelemetry({ nodeBurn: K.nodeBurn, tarOffset: K.tarOffset, nodes: K.nodes, tarName: K.tarName, tarType: K.tarType, tarBody: K.tarBody });
  const { body, ...raw } = useOrbit();
  const { now, speed } = useNumbers({ now: K.ut, speed: K.orbitalVelocity });
  const t = useNumbers({ sma: K.tarSma, ecc: K.tarEcc, inc: K.tarInc, lan: K.tarLan, argPe: K.tarArgPe, ta: K.tarTrueAnomaly });

  const el = orbitOf(raw);
  const fromOrbits = {
    burn: () => {
      const mu = el && speed !== undefined ? muOf(el, speed) : undefined;
      return el && mu && now !== undefined ? burnAim(stateAtUT(el, now, mu, body), parseNodes(nodes), now) : null;
    },
    target: (): Vec3 | null => {
      if (body && tarName === body && tarType === "CelestialBody") return [0, 0, -1]; // the body it goes round
      const tEl = tarName && body && tarBody === body ? orbitOf(t) : undefined;
      return el && tEl ? targetDirection(el, tEl) : null;
    },
  };
  return aimMarkers(vec(nodeBurn) ?? fromOrbits.burn(), vec(tarOffset) ?? fromOrbits.target());
}
