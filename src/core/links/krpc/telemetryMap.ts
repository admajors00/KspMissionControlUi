/**
 * Telemetry vocabulary → kRPC. Each app key (a Telemachus API string) maps to one remote call that kRPC can
 * stream, plus a conversion to Telemachus's units and conventions, so the consoles can't tell which link a
 * value came from.
 *
 * Open for extension, closed for modification: support for a new key is one `register` call, here or from
 * anywhere else; KrpcLink never changes.
 */
import type { SpaceCenter } from "@krpc-org/krpc";
import type { TelemetryValue } from "../../api/protocol";
import { K } from "../../api/keys";
import type { CraftHandles, GlobalHandles } from "./handles";

export type Scope = "craft" | "global";

export interface StreamEntry {
  kind: "stream";
  scope: Scope;
  /** kRPC refuses this for any craft but KSP's active one. */
  activeOnly?: boolean;
  /** Exactly one remote call on resolved handles; the client turns it into a stream. */
  call: (craft: CraftHandles, global: GlobalHandles) => Promise<unknown>;
  convert?: (raw: unknown) => TelemetryValue | undefined | Promise<TelemetryValue | undefined>;
}

/** A value computed from other keys (themselves registered), recomputed whenever one of them changes. */
export interface DerivedEntry {
  kind: "derived";
  scope: Scope;
  deps: string[];
  compute: (deps: (TelemetryValue | undefined)[]) => TelemetryValue | undefined;
}

/**
 * A stream on an object the game can swap for another (its target, the next node). `deps` are keys whose raw values
 * lead to the object; the stream moves whenever `pick` finds a different one, and the key is blank when there's none.
 */
export interface FollowEntry {
  kind: "follow";
  scope: "craft";
  activeOnly?: boolean;
  deps: string[];
  pick: (deps: unknown[]) => object | null | undefined;
  /** Exactly one remote call, as for a StreamEntry. */
  call: (found: object, craft: CraftHandles) => Promise<unknown>;
  convert?: StreamEntry["convert"];
}

export type TelemetryEntry = StreamEntry | DerivedEntry | FollowEntry;

export class TelemetryRegistry {
  private readonly exact = new Map<string, TelemetryEntry>();
  private readonly patterns: { re: RegExp; make: (m: RegExpMatchArray) => TelemetryEntry }[] = [];

  register(key: string, entry: TelemetryEntry): this {
    this.exact.set(key, entry);
    return this;
  }
  /** For parameterised keys such as `r.resource[LiquidFuel]`. */
  registerPattern(re: RegExp, make: (m: RegExpMatchArray) => TelemetryEntry): this {
    this.patterns.push({ re, make });
    return this;
  }
  resolve(key: string): TelemetryEntry | undefined {
    const e = this.exact.get(key);
    if (e) return e;
    for (const p of this.patterns) {
      const m = key.match(p.re);
      if (m) return p.make(m);
    }
    return undefined;
  }
  keys(): string[] {
    return [...this.exact.keys()];
  }
}

// ---------- conversions ----------

const DEG = 180 / Math.PI;
const deg = (r: unknown) => (typeof r === "number" ? r * DEG : undefined);
const kilo = (v: unknown) => (typeof v === "number" ? v / 1000 : undefined);
const enumName = (v: unknown) => (v && typeof v === "object" && "name" in v ? String((v as { name: string }).name) : undefined);
/** kRPC reference frames are left-handed with y along the spin axis; KSP's orbit frame swaps y and z. */
const zup = (v: unknown) => (Array.isArray(v) && v.length === 3 ? [v[0], v[2], v[1]] : undefined);

/** kRPC's surface frame is x up, y north, z east. */
const northEastUp = (v: unknown) => (Array.isArray(v) && v.length === 3 ? [v[1], v[2], v[0]] : undefined);

/** Readable situation, like KSP's own Vessel.GetSituationString that Telemachus reports. */
export const SITUATION_TEXT: Record<string, string> = {
  preLaunch: "Pre-Launch",
  orbiting: "Orbiting",
  subOrbital: "Sub-Orbital",
  escaping: "Escaping",
  flying: "Flying",
  landed: "Landed",
  splashed: "Splashed Down",
  docked: "Docked",
};

/** kRPC SASMode names → KSP's VesselAutopilot.AutopilotMode names (what Telemachus reports). */
export const SAS_FROM_KRPC: Record<string, string> = {
  stabilityAssist: "StabilityAssist",
  maneuver: "Maneuver",
  prograde: "Prograde",
  retrograde: "Retrograde",
  normal: "Normal",
  antiNormal: "Antinormal",
  radial: "RadialOut",
  antiRadial: "RadialIn",
  target: "Target",
  antiTarget: "AntiTarget",
};

/** Internal keys used by derived values. */
export const KR = {
  gamePaused: "krpc.paused",
  packed: "krpc.packed",
  canCommunicate: "krpc.canCommunicate",
  targetPort: "krpc.targetPort",
  targetVessel: "krpc.targetVessel",
  targetBody: "krpc.targetBody",
  nodes: "krpc.nodes",
} as const;

/** Signal code for a craft on rails (beyond physics range): it ignores control input. */
export const SIGNAL_ON_RAILS = 6;

const craft = (call: StreamEntry["call"], convert?: StreamEntry["convert"], activeOnly = false): StreamEntry => ({
  kind: "stream",
  scope: "craft",
  call,
  convert,
  activeOnly,
});
const global = (call: (g: GlobalHandles) => Promise<unknown>, convert?: StreamEntry["convert"]): StreamEntry => ({
  kind: "stream",
  scope: "global",
  call: (_c, g) => call(g),
  convert,
});

/** The mappings the consoles use. */
export function defaultTelemetry(): TelemetryRegistry {
  const r = new TelemetryRegistry();
  // --- craft & position
  r.register(K.name, craft((c) => c.vessel.getName()))
    .register(K.situation, craft((c) => c.vessel.getSituation(), (v) => SITUATION_TEXT[enumName(v) ?? ""] ?? enumName(v)))
    .register(K.altitude, craft((c) => c.flightSurface.getMeanAltitude()))
    .register(K.radarAlt, craft((c) => c.flightSurface.getSurfaceAltitude()))
    .register(K.lat, craft((c) => c.flightSurface.getLatitude()))
    .register(K.lon, craft((c) => c.flightSurface.getLongitude()))
    .register(K.surfaceSpeed, craft((c) => c.flightBody.getSpeed()))
    .register(K.verticalSpeed, craft((c) => c.flightBody.getVerticalSpeed()))
    .register(K.orbitalVelocity, craft((c) => c.orbit.getSpeed()))
    .register(K.orbitPos, craft((c) => c.vessel.position(c.bodyNonRotating), zup))
    .register(K.orbitVel, craft((c) => c.vessel.velocity(c.bodyNonRotating), zup))
    .register(K.geeForce, craft((c) => c.flightSurface.getGForce()))
    .register(K.mass, craft((c) => c.vessel.getMass(), kilo)) // kg → t
    .register(K.mach, craft((c) => c.flightSurface.getMach()))
    .register(K.dynPressure, craft((c) => c.flightSurface.getDynamicPressure(), kilo)) // Pa → kPa
    .register(K.staticPressure, craft((c) => c.flightSurface.getStaticPressure(), kilo))
    .register(K.atmoDensity, craft((c) => c.flightSurface.getAtmosphereDensity()))
    .register(K.atmoTemp, craft((c) => c.flightSurface.getStaticAirTemperature()))
    .register(K.extTemp, craft((c) => c.flightSurface.getTotalAirTemperature()))
    .register(K.ias, craft((c) => c.flightSurface.getEquivalentAirSpeed()))
    .register(K.missionTime, craft((c) => c.vessel.getMET()))
    .register(K.currentStage, craft((c) => c.control.getCurrentStage()))
    .register(K.crewCount, craft((c) => c.vessel.getCrewCount()))
    .register(K.crewCapacity, craft((c) => c.vessel.getCrewCapacity()))
    .register(K.biome, craft((c) => c.vessel.getBiome()))
    .register(K.body, craft((c) => c.body.getName()))
    .register(K.referenceBody, craft((c) => c.body.getName()));

  // --- action groups & controls
  r.register(K.sasValue, craft((c) => c.control.getSAS()))
    .register(K.rcsValue, craft((c) => c.control.getRCS()))
    .register(K.gearValue, craft((c) => c.control.getGear()))
    .register(K.brakeValue, craft((c) => c.control.getBrakes()))
    .register(K.lightValue, craft((c) => c.control.getLights()))
    .register(K.abortValue, craft((c) => c.control.getAbort()))
    .register(K.precisionValue, craft((c) => c.control.getPrecisionMode(), undefined, true))
    .register(K.throttle, craft((c) => c.control.getThrottle()))
    .register(K.wheelThrottle, craft((c) => c.control.getWheelThrottle()))
    .register(K.wheelSteer, craft((c) => c.control.getWheelSteering()))
    .register(K.sasMode, craft((c) => c.control.getSASMode(), (v) => SAS_FROM_KRPC[enumName(v) ?? ""] ?? enumName(v)));
  for (let n = 0; n <= 9; n++) r.register(`v.ag${n}Value`, craft((c) => c.control.getActionGroup(n)));

  // --- orbit (kRPC angles are radians; Telemachus reports degrees)
  r.register(K.ApA, craft((c) => c.orbit.getApoapsisAltitude()))
    .register(K.PeA, craft((c) => c.orbit.getPeriapsisAltitude()))
    .register(K.timeToAp, craft((c) => c.orbit.getTimeToApoapsis()))
    .register(K.timeToPe, craft((c) => c.orbit.getTimeToPeriapsis()))
    .register(K.inclination, craft((c) => c.orbit.getInclination(), deg))
    .register(K.eccentricity, craft((c) => c.orbit.getEccentricity()))
    .register(K.sma, craft((c) => c.orbit.getSemiMajorAxis()))
    .register(K.period, craft((c) => c.orbit.getPeriod()))
    .register(K.argPe, craft((c) => c.orbit.getArgumentOfPeriapsis(), deg))
    .register(K.lan, craft((c) => c.orbit.getLongitudeOfAscendingNode(), deg))
    .register(K.trueAnomaly, craft((c) => c.orbit.getTrueAnomaly(), deg));

  // --- navball. kRPC's positive roll banks right; Telemachus's positive roll is left wing down.
  r.register(K.heading, craft((c) => c.flightSurface.getHeading()))
    .register(K.pitch, craft((c) => c.flightSurface.getPitch()))
    .register(K.roll, craft((c) => c.flightSurface.getRoll(), (v) => (typeof v === "number" ? -v : undefined)));

  // --- where the target and the next burn are. Measured from the craft in the game itself: orbits read at
  // different moments (or over different links) are hundreds of metres apart, which is no use for docking.
  r.register(KR.targetPort, global((g) => g.spaceCenter.getTargetDockingPort()))
    .register(KR.targetVessel, global((g) => g.spaceCenter.getTargetVessel()))
    .register(KR.targetBody, global((g) => g.spaceCenter.getTargetBody()))
    .register(KR.nodes, craft((c) => c.control.getNodes()))
    .register(K.tarOffset, {
      kind: "follow",
      scope: "craft",
      activeOnly: true, // KSP's target belongs to its active craft
      deps: [KR.targetPort, KR.targetVessel, KR.targetBody],
      pick: (found) => found.find((t): t is object => !!t),
      call: (t, c) => (t as SpaceCenter.Vessel | SpaceCenter.CelestialBody | SpaceCenter.DockingPort).position(c.surfaceFrame),
      convert: northEastUp,
    })
    .register(K.nodeBurn, {
      kind: "follow",
      scope: "craft",
      deps: [KR.nodes],
      pick: ([nodes]) => (Array.isArray(nodes) ? (nodes[0] as object | undefined) : undefined),
      call: (n, c) => (n as SpaceCenter.Node).remainingBurnVector(c.surfaceFrame),
      convert: northEastUp,
    });

  // --- delta-v
  r.register(K.dvReady, craft((c) => c.vessel.getDeltaVReady()))
    .register(K.dvTotalVac, craft((c) => c.vessel.getVacuumDeltaV()))
    .register(K.dvTotalActual, craft((c) => c.vessel.getDeltaV()))
    .register(K.dvBurnTime, craft((c) => c.vessel.getBurnTime()));

  // --- resources
  r.register(K.resourceNames, craft((c) => c.resources.getNames()))
    .registerPattern(/^r\.resource\[(.+)\]$/, (m) => craft((c) => c.resources.amount(m[1])))
    .registerPattern(/^r\.resourceMax\[(.+)\]$/, (m) => craft((c) => c.resources.max(m[1])));

  // --- comms
  r.register(K.commConnected, craft((c) => c.comms.getCanCommunicate()))
    .register(K.commSignal, craft((c) => c.comms.getSignalStrength()))
    .register(K.commDelay, craft((c) => c.comms.getSignalDelay()))
    .register(K.commControl, craft((c) => c.control.getState(), (v) => enumName(v)?.toUpperCase()));

  // --- time (global)
  r.register(K.ut, global((g) => g.spaceCenter.getUT()))
    .register(K.warpRate, global((g) => g.spaceCenter.getWarpRate()))
    .register(K.warpIndex, global((g) => g.spaceCenter.getRailsWarpFactor()))
    .register(K.isPaused, global((g) => g.krpc.getPaused()));

  // --- signal: Telemachus's p.paused codes, worked out for the selected craft
  r.register(KR.gamePaused, global((g) => g.krpc.getPaused()))
    .register(KR.packed, craft((c) => c.vessel.getPacked()))
    .register(K.paused, {
      kind: "derived",
      scope: "craft",
      deps: [KR.gamePaused, KR.packed],
      compute: ([paused, packed]) => (paused === true ? 1 : packed === true ? SIGNAL_ON_RAILS : paused === undefined ? undefined : 0),
    });
  return r;
}
