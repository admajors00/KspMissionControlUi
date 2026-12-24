import { useStore } from "zustand";
import { useNamedTelemetry, useNumbers, useService } from "../../app/hooks";
import { defineSource } from "../../app/sources";
import { K } from "../../core/api/keys";
import { planLegs, relativeInclination } from "./maneuver";
import { maneuverDraft, withDraft } from "./maneuverDraft";
import { relativeVelocity, sharedApproach } from "./rendezvous";
import { useFlightPlan } from "./useFlightPlan";
import { useOrbit } from "../../app/useOrbit";

/** What we know of the body the craft goes round: "@orbit.atmo"… (the orbit itself is plain telemetry: o.ApA, o.PeA…). */
export const orbitSource = defineSource({
  id: "orbit",
  title: "ORBIT",
  fields: [
    { id: "body", label: "REF BODY", format: "text" },
    { id: "atmo", label: "ATMOSPHERE TOP", format: "dist" },
    { id: "safePe", label: "LOWEST SAFE PERIAPSIS", format: "dist" },
  ],
  useValues: function useOrbitValues() {
    const { body, b } = useOrbit();
    return { body, atmo: b?.atmo, safePe: b?.atmo ?? 0 };
  },
});

/**
 * The target, worked out from both orbits when they go round the same body: relative velocity on each axis, and along
 * the planned nodes (as the 3D map has them) the closest approach and the planes' angle.
 */
export const targetSource = defineSource({
  id: "target",
  title: "TARGET",
  fields: [
    { id: "name", label: "TGT", format: "text" },
    { id: "has", label: "HAS A TARGET", format: "bool" },
    { id: "range", label: "RANGE", format: "dist" },
    { id: "relVel", label: "REL VEL", format: "num1", unit: "m/s" },
    { id: "relX", label: "X RADIAL", format: "signed1", unit: "m/s" },
    { id: "relY", label: "Y NORMAL", format: "signed1", unit: "m/s" },
    { id: "relZ", label: "Z PROGRADE", format: "signed1", unit: "m/s" },
    { id: "closest", label: "CLOSEST", format: "dist" },
    { id: "timeToCA", label: "TIME TO CA", format: "duration" },
    { id: "relInc", label: "REL INC", format: "num2", unit: "°" },
  ],
  useValues: function useTargetValues() {
    const { name } = useNamedTelemetry({ name: K.tarName });
    const { range, relVel } = useNumbers({ range: K.tarDistance, relVel: K.tarRelVel });
    const plan = useFlightPlan();
    const draft = useStore(useService(maneuverDraft).store);
    const approaches = useService(sharedApproach);
    const tarName = typeof name === "string" && name ? name : undefined;
    const { now, orbit } = plan;
    const tOrbit = plan.target?.orbit;
    const rel = orbit && tOrbit && now !== undefined ? relativeVelocity(orbit, tOrbit, now) : undefined;
    const meeting = plan.inOrbit && plan.target?.inOrbit && orbit && tOrbit && now !== undefined;
    const approach = meeting ? approaches.get(orbit, planLegs(orbit, withDraft(plan.nodes, draft).nodes, now), tOrbit, now) : undefined;
    return {
      name: tarName ?? "NONE",
      has: !!tarName,
      range,
      relVel: rel ? Math.hypot(...rel) : relVel,
      relX: rel?.[0],
      relY: rel?.[1],
      relZ: rel?.[2],
      // only while both orbit the same body; a list row can hide them meanwhile
      closest: meeting ? approach?.distance : undefined,
      timeToCA: meeting && approach ? approach.ut - now : undefined,
      relInc: meeting ? relativeInclination(orbit, tOrbit) : undefined,
    };
  },
});
