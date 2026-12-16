import { BODIES } from "../../../shared/domain/bodies";
import { useNamedTelemetry, useNumbers } from "../../app/hooks";
import { K } from "../../core/api/keys";

/** The followed craft's orbit, with what we know of the body it goes round. */
export function useOrbit() {
  const { ref } = useNamedTelemetry({ ref: K.referenceBody });
  const orbit = useNumbers({
    ap: K.ApA,
    pe: K.PeA,
    tAp: K.timeToAp,
    tPe: K.timeToPe,
    inc: K.inclination,
    ecc: K.eccentricity,
    sma: K.sma,
    period: K.period,
    argPe: K.argPe,
    lan: K.lan,
    ta: K.trueAnomaly,
  });
  const body = typeof ref === "string" ? ref : undefined;
  return { ...orbit, body, b: body ? BODIES[body] : undefined };
}
