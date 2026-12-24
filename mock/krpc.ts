/**
 * Mock kRPC server: "Protobuf over WebSockets", protocol version 2, as kRPC 0.8 serves it on port 50001.
 *
 * It describes only the procedures Mission Control uses (the client builds its classes from the server's
 * definitions, so that's all it needs) and serves them from MockCraft objects, so the real @krpc-org/krpc
 * client can be tested end to end without KSP.
 */
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { BinaryReader, BinaryWriter } from "@bufbuild/protobuf/wire";
import { WebSocketServer, type WebSocket } from "ws";
import { meanAnomaly } from "../shared/domain/kepler";
import { elementsAt, positionAt } from "../shared/domain/orbit";
import { add, burnDirection, cross, dot, muOfState, stateAtUT, stateOf, sub as minus, unit } from "../shared/domain/state";
import { mockBody, mockBodyOrbit, mockGM } from "./bodies";
import type { MockPart, MockPartsSim } from "./parts";
import { MOCK_WAYPOINTS, mockBiome, mockHasOcean, mockTerrain } from "./terrain";

// The client's generated schema (not exported by the package's entry point, so import the file directly).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const pb: any = await import(new URL("../node_modules/@krpc-org/krpc/src/schema/krpc_pb.js", import.meta.url).href);
const { MessageSchema, ServicesSchema, TupleSchema, ListSchema, DictionarySchema, DictionaryEntrySchema, ProcedureCallSchema, Type_TypeCode: TC } = pb;

// ---------- the craft model the mock serves ----------

export type Vec3 = [number, number, number];

export interface FlightData {
  meanAltitude: number; surfaceAltitude: number; latitude: number; longitude: number; speed: number; verticalSpeed: number;
  gForce: number; mach: number; dynamicPressure: number; staticPressure: number; atmosphereDensity: number;
  staticAirTemperature: number; totalAirTemperature: number; equivalentAirSpeed: number; heading: number; pitch: number; roll: number;
}
export interface OrbitData {
  speed: number; apoapsisAltitude: number; periapsisAltitude: number; timeToApoapsis: number; timeToPeriapsis: number;
  inclination: number; eccentricity: number; semiMajorAxis: number; period: number; argumentOfPeriapsis: number;
  longitudeOfAscendingNode: number; trueAnomaly: number;
}
export interface ControlData {
  throttle: number; wheelThrottle: number; wheelSteering: number; pitch: number; yaw: number; roll: number; right: number; up: number; forward: number;
  sas: boolean; rcs: boolean; gear: boolean; brakes: boolean; lights: boolean; abort: boolean; precisionMode: boolean;
  /** kRPC SASMode name, e.g. "stabilityAssist". */
  sasMode: string;
  actionGroups: boolean[];
}

/** Units and conventions as kRPC reports them: SI units, radians for orbit angles, roll positive = bank right. */
export interface MockCraft {
  name: string;
  /** kRPC VesselType name. */
  type: string;
  body: string;
  situation(): string;
  /** "surface" = the craft's surface frame; "body" = the body's rotating frame (surface velocity). */
  flight(frame: "surface" | "body"): FlightData;
  orbit(): OrbitData;
  /** Position and velocity in the body's non-rotating frame (left-handed, y along the spin axis). */
  stateVectors(): { position: Vec3; velocity: Vec3 };
  control: ControlData;
  activateNextStage(): void;
  currentStage(): number;
  mass(): number; met(): number; crewCount(): number; crewCapacity(): number; biome(): string;
  deltaV(): number; vacuumDeltaV(): number; burnTime(): number;
  resources(): Record<string, [number, number]>;
  comms(): { canCommunicate: boolean; signalStrength: number; signalDelay: number };
  physicsRange: number;
  /** Current thrust, N (0 when the craft has no thrust model). */
  thrust?(): number;
  /** The craft's parts, when it has a parts model (switchboards and faults work on these). */
  partsSim?: MockPartsSim;
}

export interface MockWorld {
  crafts: MockCraft[];
  active: number;
  ut(): number;
  paused: boolean;
  warpIndex: number;
  /** Craft is beyond its physics range from the active craft: on rails. */
  packed(i: number): boolean;
  /** How far a body has turned, degrees. */
  rotationAngle(body: string): number;
  /** KSP's target (the active craft's), shared with the Telemachus mock. */
  target: MockTarget | null;
  /** The active craft's maneuver nodes, shared with the Telemachus mock; Δv is radial, normal, prograde. */
  nodes(): { UT: number; dv: Vec3 }[];
}

export type MockTarget = { kind: "body"; name: string } | { kind: "vessel"; name: string; craft: number };

/** Kerbol's bodies in KSP's FlightGlobals.Bodies order (the index Telemachus's b.name[i] and tar.setTargetBody use). */
export const MOCK_BODIES = ["Sun", "Kerbin", "Mun", "Minmus", "Moho", "Eve", "Duna", "Ike", "Jool", "Laythe", "Vall", "Bop", "Tylo", "Gilly", "Pol", "Dres", "Eeloo"];

// ---------- type descriptors ----------

type T = { code: number; service?: string; name?: string; types?: T[]; nullable?: boolean };
/** Structures the mock serves, with their fields in order (a value is an array of the fields' values). */
const STRUCTS: Record<string, [field: string, type: T][]> = {};
const t = {
  double: { code: TC.DOUBLE }, float: { code: TC.FLOAT }, sint32: { code: TC.SINT32 }, uint32: { code: TC.UINT32 },
  uint64: { code: TC.UINT64 }, bool: { code: TC.BOOL }, string: { code: TC.STRING },
  cls: (name: string, service = "SpaceCenter"): T => ({ code: TC.CLASS, service, name }),
  /** A class reference that may be null (kRPC marks these nullable: a part's parent, an absent module). */
  ncls: (name: string): T => ({ code: TC.CLASS, service: "SpaceCenter", name, nullable: true }),
  en: (name: string): T => ({ code: TC.ENUMERATION, service: "SpaceCenter", name }),
  tuple3: { code: TC.TUPLE, types: [{ code: TC.DOUBLE }, { code: TC.DOUBLE }, { code: TC.DOUBLE }] } as T,
  list: (x: T): T => ({ code: TC.LIST, types: [x] }),
  dict: (k: T, v: T): T => ({ code: TC.DICTIONARY, types: [k, v] }),
  struct: (name: string): T => ({ code: TC.STRUCT, service: "SpaceCenter", name }),
};
STRUCTS.LaunchSite = [
  ["Name", t.string], ["Body", t.cls("CelestialBody")], ["EditorFacility", t.en("EditorFacility")],
  ["Latitude", t.double], ["Longitude", t.double], ["Altitude", t.double],
];

const ENUMS: Record<string, string[]> = {
  VesselSituation: ["preLaunch", "orbiting", "subOrbital", "escaping", "flying", "landed", "splashed", "docked"],
  VesselType: ["base", "debris", "lander", "plane", "probe", "relay", "rover", "ship", "station", "spaceObject", "unknown", "eva", "flag", "deployedScienceController", "deployedSciencePart", "droppedPart", "deployedGroundPart"],
  SASMode: ["stabilityAssist", "maneuver", "prograde", "retrograde", "normal", "antiNormal", "radial", "antiRadial", "target", "antiTarget"],
  ControlState: ["full", "partial", "none"],
  EditorFacility: ["vab", "sph", "none"],
};
const pascal = (camel: string) => camel.replace(/^./, (c) => c.toUpperCase());

// ---------- encoding ----------

function encode(type: T, v: unknown): Uint8Array {
  const w = new BinaryWriter();
  switch (type.code) {
    case TC.DOUBLE: return w.double(Number(v)).finish();
    case TC.FLOAT: return w.float(Number(v)).finish();
    case TC.SINT32: return w.sint32(Number(v)).finish();
    case TC.UINT32: return w.uint32(Number(v)).finish();
    case TC.UINT64: return w.uint64(BigInt(v as number | bigint)).finish();
    case TC.BOOL: return w.bool(!!v).finish();
    case TC.STRING: return w.string(String(v)).finish();
    case TC.CLASS: return w.uint64(v === null ? 0n : (v as bigint)).finish();
    case TC.ENUMERATION: return w.sint32(ENUMS[type.name!].indexOf(String(v))).finish();
    case TC.STRUCT: {
      const fields = STRUCTS[type.name!];
      return toBinary(TupleSchema, create(TupleSchema, { items: fields.map(([, ft], i) => encode(ft, (v as unknown[])[i])) }));
    }
    case TC.TUPLE: return toBinary(TupleSchema, create(TupleSchema, { items: (v as unknown[]).map((x, i) => encode(type.types![i], x)) }));
    case TC.LIST: return toBinary(ListSchema, create(ListSchema, { items: (v as unknown[]).map((x) => encode(type.types![0], x)) }));
    case TC.DICTIONARY:
      return toBinary(DictionarySchema, create(DictionarySchema, {
        entries: [...(v as Map<unknown, unknown>)].map(([k, x]) => create(DictionaryEntrySchema, { key: encode(type.types![0], k), value: encode(type.types![1], x) })),
      }));
    default: throw new Error(`mock: can't encode type ${type.code}`);
  }
}

function decode(type: T, b: Uint8Array): unknown {
  const r = new BinaryReader(b);
  switch (type.code) {
    case TC.DOUBLE: return r.double();
    case TC.FLOAT: return r.float();
    case TC.SINT32: return r.sint32();
    case TC.UINT32: return r.uint32();
    case TC.UINT64: case TC.CLASS: return b.length ? BigInt(r.uint64()) : 0n; // a null object arrives empty
    case TC.BOOL: return r.bool();
    case TC.STRING: return r.string();
    case TC.ENUMERATION: return ENUMS[type.name!][r.sint32()];
    default: throw new Error(`mock: can't decode type ${type.code}`);
  }
}

// ---------- remote objects ----------

type Obj = { cls: string; craft?: number; frame?: string; body?: string; part?: number; sub?: number; name?: string };

class Objects {
  private byId = new Map<bigint, Obj>();
  private byKey = new Map<string, bigint>();
  private next = 1n;
  id(o: Obj): bigint {
    const key = `${o.cls}|${o.craft ?? ""}|${o.frame ?? ""}|${o.body ?? ""}|${o.part ?? ""}|${o.sub ?? ""}|${o.name ?? ""}`;
    let id = this.byKey.get(key);
    if (id === undefined) {
      id = this.next++;
      this.byKey.set(key, id);
      this.byId.set(id, o);
    }
    return id;
  }
  get(id: bigint, cls: string): Obj {
    const o = this.byId.get(id);
    if (!o || o.cls !== cls) throw new Error(`No ${cls} with id ${id}`);
    return o;
  }
}

// ---------- procedures ----------

interface Proc {
  service: string;
  name: string;
  params: T[];
  ret?: T;
  run(args: unknown[]): unknown;
}

function procedures(world: MockWorld, objects: Objects): Proc[] {
  const P: Proc[] = [];
  const sc = (name: string, params: T[], ret: T | undefined, run: Proc["run"]) => P.push({ service: "SpaceCenter", name, params, ret, run });
  const craftOf = (id: unknown, cls = "Vessel") => {
    const o = objects.get(id as bigint, cls);
    return { o, c: world.crafts[o.craft!], i: o.craft! };
  };
  const vesselId = (i: number) => objects.id({ cls: "Vessel", craft: i });
  const prop = (cls: string, name: string, ret: T, get: (c: MockCraft, o: Obj, i: number) => unknown) =>
    sc(`${cls}_get_${name}`, [t.cls(cls)], ret, ([self]) => {
      const { c, o, i } = craftOf(self, cls);
      return get(c, o, i);
    });

  // KRPC service
  P.push({ service: "KRPC", name: "get_Paused", params: [], ret: t.bool, run: () => world.paused });
  P.push({ service: "KRPC", name: "set_Paused", params: [t.bool], run: ([v]) => void (world.paused = v as boolean) });

  // SpaceCenter
  sc("get_UT", [], t.double, () => world.ut());
  sc("get_WarpRate", [], t.float, () => [1, 5, 10, 50, 100, 1000, 10000, 100000][world.warpIndex]);
  sc("get_RailsWarpFactor", [], t.sint32, () => world.warpIndex);
  sc("set_RailsWarpFactor", [t.sint32], undefined, ([v]) => void (world.warpIndex = Math.max(0, Math.min(7, v as number))));
  sc("get_ActiveVessel", [], t.cls("Vessel"), () => vesselId(world.active));
  sc("set_ActiveVessel", [t.cls("Vessel")], undefined, ([v]) => void (world.active = craftOf(v).i));
  sc("get_Vessels", [], t.list(t.cls("Vessel")), () => world.crafts.map((_, i) => vesselId(i)));
  // Targets
  const bodyId = (name: string) => objects.id({ cls: "CelestialBody", body: name });
  sc("get_Bodies", [], t.dict(t.string, t.cls("CelestialBody")), () => new Map(MOCK_BODIES.map((n) => [n, bodyId(n)])));
  sc("get_TargetBody", [], t.ncls("CelestialBody"), () => (world.target?.kind === "body" ? bodyId(world.target.name) : null));
  sc("set_TargetBody", [t.ncls("CelestialBody")], undefined, ([b]) => {
    world.target = b ? { kind: "body", name: objects.get(b as bigint, "CelestialBody").body! } : null;
  });
  sc("get_TargetVessel", [], t.ncls("Vessel"), () => (world.target?.kind === "vessel" ? vesselId(world.target.craft) : null));
  sc("get_TargetDockingPort", [], t.ncls("DockingPort"), () => null);
  sc("set_TargetVessel", [t.ncls("Vessel")], undefined, ([v]) => {
    if (!v) return void (world.target = null);
    const { c, i } = craftOf(v);
    if (i === world.active) throw new Error("A vessel can't target itself");
    world.target = { kind: "vessel", name: c.name, craft: i };
  });
  sc("ClearTarget", [], undefined, () => void (world.target = null));
  sc("Quicksave", [], undefined, () => {});
  sc("Quickload", [], undefined, () => {});

  // Vessel
  prop("Vessel", "Name", t.string, (c) => c.name);
  prop("Vessel", "Type", t.en("VesselType"), (c) => c.type);
  prop("Vessel", "Situation", t.en("VesselSituation"), (c) => c.situation());
  // a craft without a parts model stands for one out of physics range, which has no parts in memory
  prop("Vessel", "Loaded", t.bool, (c, _o, i) => i === world.active || !!c.partsSim);
  prop("Vessel", "Packed", t.bool, (_c, _o, i) => world.packed(i));
  prop("Vessel", "PhysicsRange", t.float, (c, _o, i) => (i === world.active ? 2500 : c.physicsRange || 350));
  sc("Vessel_set_PhysicsRange", [t.cls("Vessel"), t.float], undefined, ([self, v]) => void (craftOf(self).c.physicsRange = v as number));
  for (const [name, cls] of [["Orbit", "Orbit"], ["Control", "Control"], ["Resources", "Resources"], ["Comms", "Comms"]] as const) {
    prop("Vessel", name, t.cls(cls), (_c, _o, i) => objects.id({ cls, craft: i }));
  }
  prop("Vessel", "SurfaceReferenceFrame", t.cls("ReferenceFrame"), (_c, _o, i) => objects.id({ cls: "ReferenceFrame", craft: i, frame: "surface" }));
  prop("Vessel", "Mass", t.float, (c) => c.mass());
  prop("Vessel", "MET", t.double, (c) => c.met());
  prop("Vessel", "Thrust", t.float, (c) => c.thrust?.() ?? 0);
  prop("Vessel", "CrewCount", t.sint32, (c) => c.crewCount());
  prop("Vessel", "CrewCapacity", t.sint32, (c) => c.crewCapacity());
  prop("Vessel", "Biome", t.string, (c) => c.biome());
  prop("Vessel", "DeltaVReady", t.bool, () => true);
  prop("Vessel", "DeltaV", t.float, (c) => c.deltaV());
  prop("Vessel", "VacuumDeltaV", t.float, (c) => c.vacuumDeltaV());
  prop("Vessel", "BurnTime", t.float, (c) => c.burnTime());
  sc("Vessel_Flight", [t.cls("Vessel"), t.cls("ReferenceFrame")], t.cls("Flight"), ([self, frame]) => {
    const { i } = craftOf(self);
    const f = objects.get(frame as bigint, "ReferenceFrame");
    return objects.id({ cls: "Flight", craft: i, frame: f.frame === "bodyRotating" ? "body" : "surface" });
  });
  // Positions in KSP's orbit frame, from the star, so that anything can be measured from anything
  const swap = (v: Vec3): Vec3 => [v[0], v[2], v[1]];
  const bodyAt = (name: string): Vec3 => {
    const o = mockBodyOrbit(name, world.ut());
    return o ? add(bodyAt(o.parent), positionAt({ ...o, ta: o.trueAnomaly }, o.trueAnomaly)) : [0, 0, 0];
  };
  const craftAt = (c: MockCraft) => add(bodyAt(c.body), swap(c.stateVectors().position));
  /** A vector in a craft's surface frame: up, north, east. */
  const inSurfaceFrame = (c: MockCraft, v: Vec3): Vec3 => {
    const up = unit(swap(c.stateVectors().position)), east = unit(cross([0, 0, 1], up));
    return [dot(v, up), dot(v, cross(up, east)), dot(v, east)];
  };
  /** A point in a frame: a craft's surface frame, or its body's (only ever asked for things at that body). */
  const seenFrom = (frame: unknown, at: Vec3): Vec3 => {
    const f = objects.get(frame as bigint, "ReferenceFrame");
    if (f.frame !== "surface") return swap(minus(at, bodyAt(f.body!)));
    const c = world.crafts[f.craft!];
    return inSurfaceFrame(c, minus(at, craftAt(c)));
  };
  sc("Vessel_Position", [t.cls("Vessel"), t.cls("ReferenceFrame")], t.tuple3, ([self, frame]) => seenFrom(frame, craftAt(craftOf(self).c)));
  sc("Vessel_Velocity", [t.cls("Vessel"), t.cls("ReferenceFrame")], t.tuple3, ([self]) => craftOf(self).c.stateVectors().velocity);
  sc("CelestialBody_Position", [t.cls("CelestialBody"), t.cls("ReferenceFrame")], t.tuple3, ([self, frame]) => seenFrom(frame, bodyAt(objects.get(self as bigint, "CelestialBody").body!)));

  // Maneuver nodes (the active craft's; the mock's burns don't use them up)
  sc("Control_get_Nodes", [t.cls("Control")], t.list(t.cls("Node")), ([self]) => {
    const { i } = craftOf(self, "Control");
    return i === world.active ? world.nodes().map((_, j) => objects.id({ cls: "Node", craft: i, sub: j })) : [];
  });
  sc("Node_RemainingBurnVector", [t.cls("Node"), t.cls("ReferenceFrame")], t.tuple3, ([self, frame]) => {
    const { c, o } = craftOf(self, "Node");
    const node = world.nodes()[o.sub!];
    if (!node) throw new Error("Node does not exist");
    const d = c.orbit(), deg = 180 / Math.PI;
    const el = { sma: d.semiMajorAxis, ecc: d.eccentricity, inc: d.inclination * deg, lan: d.longitudeOfAscendingNode * deg, argPe: d.argumentOfPeriapsis * deg, ta: d.trueAnomaly * deg };
    const orbit = stateAtUT(el, world.ut(), mockGM(c.body), c.body);
    const f = objects.get(frame as bigint, "ReferenceFrame");
    return inSurfaceFrame(world.crafts[f.craft!], burnDirection(stateOf(elementsAt(orbit, node.UT), muOfState(orbit)), node.dv));
  });

  // Orbit and body
  const RAD = Math.PI / 180;
  /** An orbit's data, whether it's a craft's or a body's. */
  const orbitOf = (id: unknown): { around: string; data: Partial<OrbitData> } => {
    const o = objects.get(id as bigint, "Orbit");
    if (o.body === undefined) return { around: world.crafts[o.craft!].body, data: world.crafts[o.craft!].orbit() };
    const b = mockBodyOrbit(o.body, world.ut())!;
    return {
      around: b.parent,
      data: { semiMajorAxis: b.sma, eccentricity: b.ecc, inclination: b.inc * RAD, argumentOfPeriapsis: b.argPe * RAD, longitudeOfAscendingNode: b.lan * RAD, period: b.period, trueAnomaly: b.trueAnomaly * RAD },
    };
  };
  const orbitProp = (name: string, ret: T, get: (o: ReturnType<typeof orbitOf>) => unknown) => sc(`Orbit_get_${name}`, [t.cls("Orbit")], ret, ([self]) => get(orbitOf(self)));
  orbitProp("Body", t.cls("CelestialBody"), (o) => bodyId(o.around));
  orbitProp("Epoch", t.double, () => world.ut());
  orbitProp("MeanAnomalyAtEpoch", t.double, ({ data }) => meanAnomaly(data.eccentricity!, data.trueAnomaly! / RAD) * RAD);
  for (const k of ["speed", "apoapsisAltitude", "periapsisAltitude", "timeToApoapsis", "timeToPeriapsis", "inclination", "eccentricity", "semiMajorAxis", "period", "argumentOfPeriapsis", "longitudeOfAscendingNode", "trueAnomaly"] as const) {
    orbitProp(pascal(k), t.double, (o) => o.data[k]);
  }
  sc("CelestialBody_get_Name", [t.cls("CelestialBody")], t.string, ([self]) => objects.get(self as bigint, "CelestialBody").body);
  const bodyProp = (name: string, ret: T, get: (body: string) => unknown) =>
    sc(`CelestialBody_get_${name}`, [t.cls("CelestialBody")], ret, ([self]) => get(objects.get(self as bigint, "CelestialBody").body!));
  bodyProp("EquatorialRadius", t.double, (b) => mockBody(b).radius);
  bodyProp("AtmosphereDepth", t.float, (b) => mockBody(b).atmo ?? 0);
  bodyProp("RotationalPeriod", t.float, (b) => mockBody(b).rotation);
  bodyProp("InitialRotation", t.float, (b) => (((world.rotationAngle(b) - (360 * world.ut()) / mockBody(b).rotation) % 360) + 360) * RAD);
  bodyProp("GravitationalParameter", t.float, (b) => mockGM(b));
  bodyProp("Orbit", t.ncls("Orbit"), (b) => (mockBodyOrbit(b, world.ut()) ? objects.id({ cls: "Orbit", body: b }) : null));
  bodyProp("HasOcean", t.bool, (b) => mockHasOcean(b));
  // Terrain, for the ground track map: the sea floor (bedrock) and the surface (water counts as 0)
  const heightAt = (self: unknown, lat: unknown, lon: unknown) => mockTerrain(objects.get(self as bigint, "CelestialBody").body!, lat as number, lon as number);
  sc("CelestialBody_BedrockHeight", [t.cls("CelestialBody"), t.double, t.double], t.double, ([self, lat, lon]) => heightAt(self, lat, lon));
  sc("CelestialBody_SurfaceHeight", [t.cls("CelestialBody"), t.double, t.double], t.double, ([self, lat, lon]) => {
    const h = heightAt(self, lat, lon);
    return mockHasOcean(objects.get(self as bigint, "CelestialBody").body!) ? Math.max(0, h) : h;
  });
  sc("CelestialBody_BiomeAt", [t.cls("CelestialBody"), t.double, t.double], t.string, ([self, lat, lon]) =>
    mockBiome(objects.get(self as bigint, "CelestialBody").body!, lat as number, lon as number),
  );
  // Launch sites: stock, plus Making History's Woomerang (as if the DLC were installed)
  sc("get_LaunchSites", [], t.list(t.struct("LaunchSite")), () => [
    ["KSC", bodyId("Kerbin"), "vab", -0.0972, -74.5577, 68],
    ["Island Airfield", bodyId("Kerbin"), "sph", -1.5236, -71.9099, 133],
    ["Woomerang", bodyId("Kerbin"), "vab", 45.29, 136.11, 300],
  ]);
  // Waypoints
  sc("get_WaypointManager", [], t.cls("WaypointManager"), () => objects.id({ cls: "WaypointManager" }));
  sc("WaypointManager_get_Waypoints", [t.cls("WaypointManager")], t.list(t.cls("Waypoint")), () => MOCK_WAYPOINTS.map((_, i) => objects.id({ cls: "Waypoint", sub: i })));
  const waypointOf = (self: unknown) => MOCK_WAYPOINTS[objects.get(self as bigint, "Waypoint").sub!];
  sc("Waypoint_get_Name", [t.cls("Waypoint")], t.string, ([self]) => waypointOf(self).name);
  sc("Waypoint_get_Body", [t.cls("Waypoint")], t.cls("CelestialBody"), ([self]) => bodyId(waypointOf(self).body));
  sc("Waypoint_get_Latitude", [t.cls("Waypoint")], t.double, ([self]) => waypointOf(self).lat);
  sc("Waypoint_get_Longitude", [t.cls("Waypoint")], t.double, ([self]) => waypointOf(self).lon);
  for (const [name, frame] of [["ReferenceFrame", "bodyRotating"], ["NonRotatingReferenceFrame", "bodyNonRotating"]] as const) {
    sc(`CelestialBody_get_${name}`, [t.cls("CelestialBody")], t.cls("ReferenceFrame"), ([self]) =>
      objects.id({ cls: "ReferenceFrame", body: objects.get(self as bigint, "CelestialBody").body, frame }),
    );
  }

  // Flight
  const flightKeys = ["meanAltitude", "surfaceAltitude", "latitude", "longitude", "speed", "verticalSpeed", "gForce", "mach", "dynamicPressure", "staticPressure", "atmosphereDensity", "staticAirTemperature", "totalAirTemperature", "equivalentAirSpeed", "heading", "pitch", "roll"] as const;
  for (const k of flightKeys) {
    const name = k === "gForce" ? "GForce" : pascal(k);
    const isDouble = ["meanAltitude", "surfaceAltitude", "latitude", "longitude", "speed", "verticalSpeed"].includes(k);
    prop("Flight", name, isDouble ? t.double : t.float, (c, o) => c.flight(o.frame as "surface" | "body")[k]);
  }

  // Control
  const ctl = (name: string, key: keyof ControlData, type: T) => {
    prop("Control", name, type, (c) => c.control[key]);
    sc(`Control_set_${name}`, [t.cls("Control"), type], undefined, ([self, v]) => {
      (craftOf(self, "Control").c.control as unknown as Record<string, unknown>)[key] = v;
    });
  };
  for (const [n, k] of [["Throttle", "throttle"], ["WheelThrottle", "wheelThrottle"], ["WheelSteering", "wheelSteering"], ["Pitch", "pitch"], ["Yaw", "yaw"], ["Roll", "roll"], ["Right", "right"], ["Up", "up"], ["Forward", "forward"]] as const) ctl(n, k, t.float);
  for (const [n, k] of [["SAS", "sas"], ["RCS", "rcs"], ["Gear", "gear"], ["Brakes", "brakes"], ["Lights", "lights"], ["Abort", "abort"], ["PrecisionMode", "precisionMode"]] as const) ctl(n, k, t.bool);
  ctl("SASMode", "sasMode", t.en("SASMode"));
  prop("Control", "CurrentStage", t.sint32, (c) => c.currentStage());
  prop("Control", "State", t.en("ControlState"), () => "full");
  sc("Control_ActivateNextStage", [t.cls("Control")], t.list(t.cls("Vessel")), ([self]) => {
    const { c, i } = craftOf(self, "Control");
    if (i !== world.active) throw new Error("Not the active vessel");
    c.activateNextStage();
    return [];
  });
  sc("Control_GetActionGroup", [t.cls("Control"), t.uint32], t.bool, ([self, g]) => craftOf(self, "Control").c.control.actionGroups[g as number]);
  sc("Control_SetActionGroup", [t.cls("Control"), t.uint32, t.bool], undefined, ([self, g, v]) => void (craftOf(self, "Control").c.control.actionGroups[g as number] = v as boolean));
  sc("Control_ToggleActionGroup", [t.cls("Control"), t.uint32], undefined, ([self, g]) => {
    const ag = craftOf(self, "Control").c.control.actionGroups;
    ag[g as number] = !ag[g as number];
  });

  // Resources and comms
  prop("Resources", "Names", t.list(t.string), (c) => Object.keys(c.resources()));
  sc("Resources_Amount", [t.cls("Resources"), t.string], t.float, ([self, n]) => craftOf(self, "Resources").c.resources()[n as string]?.[0] ?? 0);
  sc("Resources_Max", [t.cls("Resources"), t.string], t.float, ([self, n]) => craftOf(self, "Resources").c.resources()[n as string]?.[1] ?? 0);
  prop("Comms", "CanCommunicate", t.bool, (c) => c.comms().canCommunicate);
  prop("Comms", "SignalStrength", t.double, (c) => c.comms().signalStrength);
  prop("Comms", "SignalDelay", t.double, (c) => c.comms().signalDelay);
  // ---------- parts (switchboards, fault engine) ----------
  const simOf = (c: MockCraft): MockPartsSim => {
    if (!c.partsSim) throw new Error(`${c.name} has no parts model in the mock`);
    return c.partsSim;
  };
  const partOf = (id: unknown, cls: string) => {
    const o = objects.get(id as bigint, cls);
    const c = world.crafts[o.craft!];
    const sim = simOf(c);
    return { o, c, sim, p: sim.parts[o.part!], i: o.part! };
  };
  const partId = (craft: number, part: number) => objects.id({ cls: "Part", craft, part });
  const sub = (cls: string, kind: keyof MockPart) => (craft: number, part: number, p: MockPart) => (p[kind] ? objects.id({ cls, craft, part }) : null);
  sc("Vessel_get_Parts", [t.cls("Vessel")], t.cls("Parts"), ([self]) => objects.id({ cls: "Parts", craft: craftOf(self).i }));
  sc("Parts_get_All", [t.cls("Parts")], t.list(t.cls("Part")), ([self]) => {
    const { c, i } = craftOf(self, "Parts");
    return (c.partsSim?.parts ?? []).map((_, j) => partId(i, j));
  });
  sc("Parts_WithTag", [t.cls("Parts"), t.string], t.list(t.cls("Part")), ([self, tag]) => {
    const { c, i } = craftOf(self, "Parts");
    return (c.partsSim?.parts ?? []).flatMap((p, j) => (p.tag === tag ? [partId(i, j)] : []));
  });
  const partProp = (name: string, ret: T, get: (p: MockPart, craft: number, part: number, sim: MockPartsSim) => unknown) =>
    sc(`Part_get_${name}`, [t.cls("Part")], ret, ([self]) => {
      const { p, o, sim } = partOf(self, "Part");
      return get(p, o.craft!, o.part!, sim);
    });
  partProp("Name", t.string, (p) => p.name);
  partProp("Title", t.string, (p) => p.title);
  // MOCK_NO_TAGS=1 behaves like an install without KSPCommunityPartModules or kOS.
  const noTags = () => {
    if (process.env.MOCK_NO_TAGS) throw new Error("KSPCommunityPartModules or kOS is not available: not installed");
  };
  partProp("Tag", t.string, (p) => (noTags(), p.tag));
  sc("Part_set_Tag", [t.cls("Part"), t.string], undefined, ([self, v]) => (noTags(), void (partOf(self, "Part").p.tag = String(v))));
  partProp("Parent", t.ncls("Part"), (p, craft) => (p.parent === null ? null : partId(craft, p.parent)));
  partProp("Crossfeed", t.bool, (p) => p.crossfeed?.enabled ?? true);
  partProp("Resources", t.cls("Resources"), (_p, craft, part) => objects.id({ cls: "Resources", craft, part }));
  for (const [kind, cls] of [["wheel", "ReactionWheel"], ["engine", "Engine"], ["solar", "SolarPanel"], ["antenna", "Antenna"], ["radiator", "Radiator"], ["light", "Light"], ["converters", "ResourceConverter"], ["drain", "ResourceDrain"]] as const) {
    const getter = cls === "ReactionWheel" ? "ReactionWheel" : cls;
    partProp(getter, t.ncls(cls), (p, craft, part) => sub(cls, kind)(craft, part, p));
  }
  // Resources: vessel-level (craft totals, above) or part-level (o.part set) lists of Resource
  sc("Resources_get_All", [t.cls("Resources")], t.list(t.cls("Resource")), ([self]) => {
    const o = objects.get(self as bigint, "Resources");
    const sim = simOf(world.crafts[o.craft!]);
    const partIdx = o.part === undefined ? sim.parts.map((_, j) => j) : [o.part];
    return partIdx.flatMap((j) => sim.parts[j].resources.map((_, k) => objects.id({ cls: "Resource", craft: o.craft, part: j, sub: k })));
  });
  const resOf = (id: unknown) => {
    const { o, sim } = partOf(id, "Resource");
    return sim.parts[o.part!].resources[o.sub!];
  };
  sc("Resource_get_Name", [t.cls("Resource")], t.string, ([self]) => resOf(self).name);
  sc("Resource_get_Amount", [t.cls("Resource")], t.float, ([self]) => resOf(self).amount);
  sc("Resource_get_Max", [t.cls("Resource")], t.float, ([self]) => resOf(self).max);
  sc("Resource_get_Enabled", [t.cls("Resource")], t.bool, ([self]) => resOf(self).enabled);
  sc("Resource_set_Enabled", [t.cls("Resource"), t.bool], undefined, ([self, v]) => void (resOf(self).enabled = v as boolean));
  // modules with kRPC classes
  const field = <K extends keyof MockPart>(cls: string, kind: K, name: string, prop: string, type: T, writable = false) => {
    sc(`${cls}_get_${name}`, [t.cls(cls)], type, ([self]) => (partOf(self, cls).p[kind] as Record<string, unknown>)[prop]);
    if (writable)
      sc(`${cls}_set_${name}`, [t.cls(cls), type], undefined, ([self, v]) => {
        (partOf(self, cls).p[kind] as Record<string, unknown>)[prop] = v;
        console.log(`  ◆ kRPC ${cls}.${name} = ${v} (${partOf(self, cls).p.tag || partOf(self, cls).p.title})`);
      });
  };
  field("ReactionWheel", "wheel", "Active", "active", t.bool, true);
  field("ReactionWheel", "wheel", "Broken", "broken", t.bool);
  field("Engine", "engine", "Active", "active", t.bool, true);
  field("Engine", "engine", "Gimballed", "gimballed", t.bool);
  field("Engine", "engine", "GimbalLocked", "gimbalLocked", t.bool, true);
  field("Engine", "engine", "ThrustLimit", "thrustLimit", t.float, true);
  field("SolarPanel", "solar", "Deployable", "deployable", t.bool);
  field("SolarPanel", "solar", "Deployed", "deployed", t.bool, true);
  field("SolarPanel", "solar", "EnergyFlow", "energyFlow", t.float);
  field("Antenna", "antenna", "Deployable", "deployable", t.bool);
  field("Antenna", "antenna", "Deployed", "deployed", t.bool, true);
  field("Radiator", "radiator", "Deployable", "deployable", t.bool);
  field("Radiator", "radiator", "Deployed", "deployed", t.bool, true);
  field("Light", "light", "Active", "active", t.bool, true);
  const conv = (id: unknown) => partOf(id, "ResourceConverter").p.converters!;
  sc("ResourceConverter_get_Count", [t.cls("ResourceConverter")], t.sint32, ([self]) => conv(self).length);
  sc("ResourceConverter_Name", [t.cls("ResourceConverter"), t.sint32], t.string, ([self, i]) => conv(self)[i as number].name);
  sc("ResourceConverter_Active", [t.cls("ResourceConverter"), t.sint32], t.bool, ([self, i]) => conv(self)[i as number].running);
  sc("ResourceConverter_Start", [t.cls("ResourceConverter"), t.sint32], undefined, ([self, i]) => void (conv(self)[i as number].running = true));
  sc("ResourceConverter_Stop", [t.cls("ResourceConverter"), t.sint32], undefined, ([self, i]) => void (conv(self)[i as number].running = false));
  // drain valve: drains its parent part
  sc("ResourceDrain_get_AvailableResources", [t.cls("ResourceDrain")], t.list(t.cls("Resource")), ([self]) => {
    const { p, o, sim } = partOf(self, "ResourceDrain");
    if (p.parent === null) return [];
    return sim.parts[p.parent].resources.flatMap((r, k) => (p.drain!.resources.includes(r.name) ? [objects.id({ cls: "Resource", craft: o.craft, part: p.parent!, sub: k })] : []));
  });
  sc("ResourceDrain_SetResource", [t.cls("ResourceDrain"), t.cls("Resource"), t.bool], undefined, ([self, r, on]) => {
    const d = partOf(self, "ResourceDrain").p.drain!;
    const name = resOf(r).name;
    d.on = on ? [...new Set([...d.on, name])] : d.on.filter((x) => x !== name);
  });
  sc("ResourceDrain_CheckResource", [t.cls("ResourceDrain"), t.cls("Resource")], t.bool, ([self, r]) => partOf(self, "ResourceDrain").p.drain!.on.includes(resOf(r).name));
  sc("ResourceDrain_Start", [t.cls("ResourceDrain")], undefined, ([self]) => {
    const { p } = partOf(self, "ResourceDrain");
    p.drain!.active = true;
    console.log(`  ◆ kRPC drain valve OPEN: ${p.drain!.on.join("+")} at ${p.drain!.rate}/s`);
  });
  sc("ResourceDrain_Stop", [t.cls("ResourceDrain")], undefined, ([self]) => {
    partOf(self, "ResourceDrain").p.drain!.active = false;
    console.log("  ◆ kRPC drain valve closed");
  });
  sc("ResourceDrain_get_Rate", [t.cls("ResourceDrain")], t.float, ([self]) => partOf(self, "ResourceDrain").p.drain!.rate);
  sc("ResourceDrain_set_Rate", [t.cls("ResourceDrain"), t.float], undefined, ([self, v]) => void (partOf(self, "ResourceDrain").p.drain!.rate = Math.max(0, v as number)));
  sc("ResourceDrain_get_MaxRate", [t.cls("ResourceDrain")], t.float, () => 50);
  sc("ResourceDrain_get_MinRate", [t.cls("ResourceDrain")], t.float, () => 0.1);
  // transfers
  const transfers: { craft: number; tr: ReturnType<MockPartsSim["startTransfer"]> }[] = [];
  sc("ResourceTransfer_static_Start", [t.cls("Part"), t.cls("Part"), t.string, t.float], t.cls("ResourceTransfer"), ([a, b, resName, amount]) => {
    const A = partOf(a, "Part");
    const B = partOf(b, "Part");
    if (A.o.craft !== B.o.craft) throw new Error("Parts are on different vessels");
    const tr = A.sim.startTransfer(A.i, B.i, String(resName), Number(amount));
    transfers.push({ craft: A.o.craft!, tr });
    console.log(`  ◆ kRPC transfer ${Number(amount).toFixed(0)} ${resName}: ${A.p.tag || A.p.title} → ${B.p.tag || B.p.title}`);
    return objects.id({ cls: "ResourceTransfer", craft: A.o.craft, sub: transfers.length - 1 });
  });
  const trOf = (id: unknown) => transfers[objects.get(id as bigint, "ResourceTransfer").sub!].tr;
  sc("ResourceTransfer_get_Amount", [t.cls("ResourceTransfer")], t.float, ([self]) => trOf(self).moved);
  sc("ResourceTransfer_get_Complete", [t.cls("ResourceTransfer")], t.bool, ([self]) => trOf(self).done);
  sc("ResourceTransfer_Cancel", [t.cls("ResourceTransfer")], undefined, ([self]) => void (trOf(self).done = true));
  sc("ResourceTransfer_Remove", [t.cls("ResourceTransfer")], undefined, () => {});
  // generic part modules: Kerbalism ProcessController (title + running fields), ModuleToggleCrossfeed (events)
  type ModuleDesc = { name: string; fields: Record<string, () => unknown>; set?: Record<string, (v: unknown) => void>; events: Record<string, () => void> };
  const modulesOf = (p: MockPart): ModuleDesc[] => {
    const out: ModuleDesc[] = [];
    for (const pr of p.processes ?? [])
      out.push({ name: "ProcessController", fields: { title: () => pr.name, running: () => pr.running }, set: { running: (v) => (pr.running = !!v) }, events: {} });
    if (p.crossfeed) {
      const cf = p.crossfeed;
      out.push({ name: "ModuleToggleCrossfeed", fields: {}, events: { "Enable Crossfeed": () => (cf.enabled = true), "Disable Crossfeed": () => (cf.enabled = false) } });
    }
    return out;
  };
  partProp("Modules", t.list(t.cls("Module")), (p, craft, part) => modulesOf(p).map((_, k) => objects.id({ cls: "Module", craft, part, sub: k })));
  const modOf = (id: unknown, cls = "Module") => {
    const { p, o } = partOf(id, cls);
    return { m: modulesOf(p)[o.sub!], o, p };
  };
  sc("Module_get_Name", [t.cls("Module")], t.string, ([self]) => modOf(self).m.name);
  sc("Module_get_FieldList", [t.cls("Module")], t.list(t.cls("PartField")), ([self]) => {
    const { m, o } = modOf(self);
    return Object.keys(m.fields).map((name) => objects.id({ cls: "PartField", craft: o.craft, part: o.part, sub: o.sub, name }));
  });
  sc("Module_get_EventList", [t.cls("Module")], t.list(t.cls("PartEvent")), ([self]) => {
    const { m, o } = modOf(self);
    return Object.keys(m.events).map((name) => objects.id({ cls: "PartEvent", craft: o.craft, part: o.part, sub: o.sub, name }));
  });
  const fieldOf = (id: unknown) => {
    const { m, o } = modOf(id, "PartField");
    return { m, name: o.name! };
  };
  sc("PartField_get_Name", [t.cls("PartField")], t.string, ([self]) => fieldOf(self).name);
  sc("PartField_get_Value", [t.cls("PartField")], t.string, ([self]) => String(fieldOf(self).m.fields[fieldOf(self).name]()));
  sc("PartField_get_BoolValue", [t.cls("PartField")], t.bool, ([self]) => !!fieldOf(self).m.fields[fieldOf(self).name]());
  sc("PartField_set_BoolValue", [t.cls("PartField"), t.bool], undefined, ([self, v]) => {
    const { m, name } = fieldOf(self);
    m.set?.[name]?.(v);
    console.log(`  ◆ kRPC field ${m.name}.${name} = ${v}`);
  });
  const eventOf = (id: unknown) => {
    const { m, o } = modOf(id, "PartEvent");
    return { m, name: o.name! };
  };
  sc("PartEvent_get_GuiName", [t.cls("PartEvent")], t.string, ([self]) => eventOf(self).name);
  sc("PartEvent_get_Name", [t.cls("PartEvent")], t.string, ([self]) => eventOf(self).name.replace(/\s+/g, ""));
  sc("PartEvent_Trigger", [t.cls("PartEvent")], undefined, ([self]) => {
    const { m, name } = eventOf(self);
    m.events[name]();
    console.log(`  ◆ kRPC event "${name}"`);
  });
  return P;
}

function serviceDefinitions(procs: Proc[]) {
  const classes = [
    "Node", "DockingPort",
    "Vessel", "Control", "Orbit", "CelestialBody", "Resources", "Comms", "Flight", "ReferenceFrame",
    "Parts", "Part", "Resource", "ReactionWheel", "Engine", "SolarPanel", "Antenna", "Radiator", "Light",
    "ResourceConverter", "ResourceDrain", "ResourceTransfer", "Module", "PartField", "PartEvent", "WaypointManager", "Waypoint",
  ];
  type TypeMsg = { code: number; service: string; name: string; types: TypeMsg[]; nullable: boolean };
  const toType = (x: T): TypeMsg => ({ code: x.code, service: x.service ?? "", name: x.name ?? "", types: (x.types ?? []).map(toType), nullable: !!x.nullable });
  const defs = (service: string) =>
    procs
      .filter((p) => p.service === service)
      .map((p) => ({
        name: p.name,
        parameters: p.params.map((x, i) => ({ name: i === 0 && /^[A-Z]\w*_/.test(p.name) && !p.name.includes("_static_") ? "this" : `arg${i}`, type: toType(x) })),
        returnType: p.ret ? toType(p.ret) : undefined,
      }));
  const krpcStatic = [
    { name: "GetServices", parameters: [], returnType: { code: TC.SERVICES } },
    { name: "AddStream", parameters: [{ name: "call", type: { code: TC.PROCEDURE_CALL } }, { name: "start", type: { code: TC.BOOL }, hasDefaultValue: true, defaultValue: encode(t.bool, true) }], returnType: { code: TC.STREAM } },
    { name: "RemoveStream", parameters: [{ name: "id", type: { code: TC.UINT64 } }] },
    { name: "SetStreamRate", parameters: [{ name: "id", type: { code: TC.UINT64 } }, { name: "rate", type: { code: TC.FLOAT } }] },
  ];
  return create(ServicesSchema, {
    services: [
      { name: "KRPC", procedures: [...krpcStatic, ...defs("KRPC")] },
      {
        name: "SpaceCenter",
        procedures: defs("SpaceCenter"),
        classes: classes.map((name) => ({ name })),
        enumerations: Object.entries(ENUMS).map(([name, values]) => ({ name, values: values.map((v, i) => ({ name: pascal(v), value: i })) })),
        structs: Object.entries(STRUCTS).map(([name, fields]) => ({ name, fields: fields.map(([f, ft]) => ({ name: f, type: toType(ft) })) })),
      },
    ],
  });
}

// ---------- server ----------

interface StreamState {
  id: bigint;
  call: { service: string; procedure: string; arguments: { position: number; value: Uint8Array }[] };
  rate: number;
  lastSent: number;
  last?: Uint8Array;
}

export function startKrpcMock(world: MockWorld, port = 50001): WebSocketServer {
  const objects = new Objects();
  const procs = procedures(world, objects);
  const byName = new Map(procs.map((p) => [`${p.service}.${p.name}`, p]));
  const services = toBinary(ServicesSchema, serviceDefinitions(procs));
  let nextStream = 1n;

  const wss = new WebSocketServer({ port });
  wss.on("connection", (ws: WebSocket) => {
    const streams = new Map<bigint, StreamState>();
    let handshaken = false;
    const send = (content: unknown) => ws.send(toBinary(MessageSchema, create(MessageSchema, { content })));

    const call = (c: StreamState["call"]): { value?: Uint8Array; isNull?: boolean; error?: { service: string; description: string } } => {
      const p = byName.get(`${c.service}.${c.procedure}`);
      if (!p) return { error: { service: c.service, description: `Procedure not found: ${c.service}.${c.procedure}` } };
      try {
        const args = p.params.map((type, i) => {
          const a = c.arguments.find((x) => x.position === i);
          return a ? decode(type, a.value) : undefined;
        });
        const v = p.run(args);
        if (!p.ret) return { value: new Uint8Array() };
        if (v === null && p.ret.code === TC.CLASS) return p.ret.nullable ? { value: new Uint8Array(), isNull: true } : { value: encode(p.ret, null) };
        return { value: encode(p.ret, v) };
      } catch (e) {
        return { error: { service: c.service, description: (e as Error).message } };
      }
    };

    ws.on("message", (data: Buffer) => {
      const msg = fromBinary(MessageSchema, new Uint8Array(data)) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
      const content = msg.content;
      if (content.case === "connectionRequest") {
        handshaken = true;
        console.log(`  ◆ kRPC client connected: "${content.value.clientName}"`);
        send({ case: "connectionResponse", value: { status: 0, protocolVersion: 2, clientIdentifier: new Uint8Array(16) } });
        return;
      }
      if (!handshaken || content.case !== "request") return;
      const req = content.value;
      const results = req.calls.map((c: StreamState["call"]) => {
        if (c.service === "KRPC") {
          if (c.procedure === "GetServices") return { value: services };
          if (c.procedure === "AddStream") {
            const inner = fromBinary(ProcedureCallSchema, c.arguments[0].value) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
            const id = nextStream++;
            const st: StreamState = { id, call: inner, rate: 0, lastSent: 0 };
            streams.set(id, st);
            setTimeout(() => pushStreams([st], true), 0); // first value right after the response
            return { value: encode(t.uint64, id) };
          }
          if (c.procedure === "RemoveStream") {
            streams.delete(decode(t.uint64, c.arguments[0].value) as bigint);
            return { value: new Uint8Array() };
          }
          if (c.procedure === "SetStreamRate") {
            const st = streams.get(decode(t.uint64, c.arguments[0].value) as bigint);
            if (st) st.rate = decode(t.float, c.arguments[1].value) as number;
            return { value: new Uint8Array() };
          }
        }
        return call(c);
      });
      send({ case: "response", value: { id: req.id, results } });
    });

    const pushStreams = (list: StreamState[], force = false) => {
      if (ws.readyState !== ws.OPEN) return;
      const now = Date.now();
      const out = [];
      for (const st of list) {
        if (!force && st.rate > 0 && now - st.lastSent < 1000 / st.rate) continue;
        const r = call(st.call);
        if (!force && r.value && st.last && Buffer.compare(Buffer.from(r.value), Buffer.from(st.last)) === 0) continue;
        st.lastSent = now;
        st.last = r.value;
        out.push({ id: st.id, result: r });
      }
      if (out.length) send({ case: "streamUpdate", value: { results: out } });
    };
    const timer = setInterval(() => pushStreams([...streams.values()]), 100);
    ws.on("close", () => {
      clearInterval(timer);
      // kRPC zeroes a client's control inputs when it disconnects
      for (const c of world.crafts) Object.assign(c.control, { pitch: 0, yaw: 0, roll: 0, right: 0, up: 0, forward: 0, wheelThrottle: 0, wheelSteering: 0 });
    });
  });
  return wss;
}
