/**
 * The craft the mock kRPC server serves. Craft 0 is the Telemachus mock's own simulated rocket, read through
 * its Telemachus keys and converted to kRPC units; craft 1 and 2 are simpler craft so that two browsers can
 * each follow and fly a different one.
 */
import type { ControlData, FlightData, MockCraft, MockWorld, OrbitData, Vec3 } from "./krpc";
import { mockBody } from "./bodies";
import { MockPartsSim, kerbalX2Parts, relayParts, roverParts } from "./parts";

const R = 600000;
const MU = 3.5316e12;
const SIDEREAL = 21549.425;
const RAD = Math.PI / 180;
/** Longitude of the launch pad, which is at angle 0 of the zup frame until the rocket launches. */
const PAD_LON = -74.5577;
/** The relay's orbit is tilted, so the 3D map has something to show. */
const RELAY_INC = 51.6 * RAD;
const RELAY_LAN = 40 * RAD;

/** The "orbit" of something sitting on the ground, as KSP reports it: at the top of an ellipse through the planet. */
function groundOrbit(r: number, angle: number): OrbitData {
  const ecc = 0.9948, omega = (2 * Math.PI) / SIDEREAL;
  return {
    speed: omega * r, apoapsisAltitude: r - R, periapsisAltitude: (r * (1 - ecc)) / (1 + ecc) - R, timeToApoapsis: 0, timeToPeriapsis: 275, inclination: 0,
    eccentricity: ecc, semiMajorAxis: r / (1 + ecc), period: 551, argumentOfPeriapsis: 0, longitudeOfAscendingNode: angle + Math.PI, trueAnomaly: Math.PI,
  };
}

/** What the Telemachus mock lends the kRPC mock. */
export interface SimAccess {
  read(key: string, args?: string[]): unknown;
  act(key: string, args?: string[]): unknown;
  /** The Telemachus mock's mutable state. */
  state: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const n = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

const SAS_TO_KRPC: Record<string, string> = {
  StabilityAssist: "stabilityAssist", Maneuver: "maneuver", Prograde: "prograde", Retrograde: "retrograde", Normal: "normal",
  Antinormal: "antiNormal", RadialOut: "radial", RadialIn: "antiRadial", Target: "target", AntiTarget: "antiTarget",
};
const SAS_FROM_KRPC = Object.fromEntries(Object.entries(SAS_TO_KRPC).map(([a, b]) => [b, a]));

/** Craft 0: the simulated rocket. kRPC inputs drive the same fly-by-wire the Telemachus mock uses. */
function simCraft(sim: SimAccess): MockCraft {
  const s = sim.state;
  const r = sim.read;
  const inputs = { pitch: 0, yaw: 0, roll: 0, right: 0, up: 0, forward: 0 };
  const applyInputs = () => {
    const any = inputs.pitch || inputs.yaw || inputs.roll;
    s.att = [inputs.pitch, inputs.yaw, inputs.roll];
    s.fbw = !!any;
    if (any) s.manual = true;
    if (inputs.right || inputs.up || inputs.forward) console.log(`  ▲ kRPC RCS right=${inputs.right} up=${inputs.up} forward=${inputs.forward}`);
  };
  const control = {} as ControlData;
  const bind = (key: keyof ControlData, get: () => unknown, set: (v: never) => void) =>
    Object.defineProperty(control, key, { get, set, enumerable: true });
  bind("throttle", () => s.throttle, (v: number) => (s.throttle = Math.max(0, Math.min(1, v))));
  for (const k of ["pitch", "yaw", "roll", "right", "up", "forward"] as const) {
    bind(k, () => inputs[k], (v: number) => {
      inputs[k] = v;
      applyInputs();
    });
  }
  for (const [k, sk] of [["sas", "sas"], ["rcs", "rcs"], ["gear", "gear"], ["brakes", "brake"], ["lights", "light"], ["abort", "abort"], ["precisionMode", "precision"]] as const) {
    bind(k, () => !!s[sk], (v: boolean) => (s[sk] = v));
  }
  bind("sasMode", () => SAS_TO_KRPC[s.sasMode] ?? "stabilityAssist", (v: string) => (s.sasMode = SAS_FROM_KRPC[v] ?? "StabilityAssist"));
  control.wheelThrottle = 0;
  control.wheelSteering = 0;
  const groups = Array.from({ length: 10 }, () => false);
  bind("actionGroups", () => groups, () => {});

  const situation = () => {
    const v = String(r("v.situationString"));
    return v === "PRELAUNCH" ? "preLaunch" : v === "ORBITING" ? "orbiting" : v === "SUB_ORBITAL" ? "subOrbital" : "flying";
  };
  const flight = (): FlightData => ({
    meanAltitude: n(r("v.altitude")),
    surfaceAltitude: n(r("v.heightFromTerrain")),
    latitude: n(r("v.lat")),
    longitude: n(r("v.long")),
    speed: n(r("v.surfaceSpeed")),
    verticalSpeed: n(r("v.verticalSpeed")),
    gForce: n(r("v.geeForce")),
    mach: n(r("v.mach")),
    dynamicPressure: n(r("v.dynamicPressurekPa")) * 1000,
    staticPressure: n(r("v.staticPressurekPa")) * 1000,
    atmosphereDensity: n(r("v.atmosphericDensity")),
    staticAirTemperature: n(r("v.atmosphericTemperature")),
    totalAirTemperature: n(r("v.externalTemperature")),
    equivalentAirSpeed: n(r("v.indicatedAirSpeed")),
    heading: n(s.heading),
    pitch: n(s.pitch),
    roll: n(s.roll), // the mock keeps roll positive = bank right, as kRPC reports it
  });
  return {
    name: "Ground Test Vehicle",
    type: "ship",
    body: "Kerbin",
    situation,
    flight,
    orbit: (): OrbitData => ({
      speed: n(r("v.obtSpeed")),
      apoapsisAltitude: n(r("o.ApA")),
      periapsisAltitude: n(r("o.PeA")),
      timeToApoapsis: n(r("o.timeToAp")),
      timeToPeriapsis: n(r("o.timeToPe")),
      inclination: n(r("o.inclination")) * RAD,
      eccentricity: n(r("o.eccentricity")),
      semiMajorAxis: n(r("o.sma")),
      period: n(r("o.period")),
      argumentOfPeriapsis: n(r("o.argumentOfPeriapsis")) * RAD,
      longitudeOfAscendingNode: n(r("o.lan")) * RAD,
      trueAnomaly: n(r("o.trueAnomaly")) * RAD,
    }),
    // Telemachus mock's o.pos is KSP's zup frame [x, y, z]; kRPC's frame is [x, z, y].
    stateVectors: () => ({ position: [s.y, 0, s.x], velocity: [s.vy, 0, s.vx] }),
    control,
    activateNextStage: () => void sim.act("f.stage"),
    thrust: () => (s.launched && n(s.throttle) > 0 && n(r("dv.totalDVActual")) > 0 ? n(s.throttle) * 215000 : 0),
    currentStage: () => n(s.stage),
    mass: () => n(r("v.mass")) * 1000,
    met: () => n(r("v.missionTime")),
    crewCount: () => 1,
    crewCapacity: () => 1,
    biome: () => String(r("v.biome")),
    deltaV: () => n(r("dv.totalDVActual")),
    vacuumDeltaV: () => n(r("dv.totalDVVac")),
    burnTime: () => n(r("dv.totalBurnTime")),
    resources: () => Object.fromEntries((r("r.resourceNameList") as string[]).map((k) => [k, [n(r("r.resource", [k])), n(r("r.resourceMax", [k]))]])),
    comms: () => ({ canCommunicate: true, signalStrength: 0.92, signalDelay: 0 }),
    physicsRange: 0,
  };
}

/** A craft whose attitude follows its control inputs: a second rocket on the pad, or a satellite in orbit. */
class SimpleCraft implements MockCraft {
  type: string;
  body = "Kerbin";
  physicsRange = 0;
  control: ControlData = {
    throttle: 0, wheelThrottle: 0, wheelSteering: 0, pitch: 0, yaw: 0, roll: 0, right: 0, up: 0, forward: 0,
    sas: false, rcs: false, gear: true, brakes: false, lights: false, abort: false, precisionMode: false,
    sasMode: "stabilityAssist", actionGroups: Array.from({ length: 10 }, () => false),
  };
  heading = 90;
  pitch: number;
  roll = 90; // VAB-style roll on the pad, like craft 0
  stage = 1;
  partsSim?: MockPartsSim;

  constructor(
    readonly name: string,
    private readonly kind: "pad" | "orbit",
    private readonly ut: () => number,
    private readonly angle0: number,
    private readonly packed: () => boolean,
  ) {
    this.type = kind === "pad" ? "ship" : "relay";
    this.pitch = kind === "pad" ? 90 : 0;
    if (kind === "orbit") this.roll = 0;
  }

  /** Attitude authority: a working reaction wheel with charge to run it (no parts model: always). */
  private canTurn(): boolean {
    const ps = this.partsSim;
    if (!ps) return true;
    return ps.powered() && ps.parts.some((p) => p.wheel?.active && !p.wheel.broken);
  }

  /** Integrate attitude from the control inputs (20/20/30 deg/s), unless on rails. */
  step(dt: number) {
    this.partsSim?.step(dt); // resources keep flowing on rails too (KSP/Kerbalism background processing)
    if (this.packed() || !this.canTurn()) return;
    const c = this.control;
    this.pitch = Math.max(-90, Math.min(90, this.pitch + c.pitch * 20 * dt));
    this.heading = (this.heading + c.yaw * 20 * dt + 360) % 360;
    this.roll = ((this.roll + c.roll * 30 * dt + 540) % 360) - 180;
    if (c.right || c.up || c.forward) console.log(`  ▲ kRPC RCS on ${this.name}: right=${c.right} up=${c.up} forward=${c.forward}`);
  }

  private radius() {
    return this.kind === "pad" ? R + 75 : R + 100000;
  }
  private omega() {
    return this.kind === "pad" ? (2 * Math.PI) / SIDEREAL : Math.sqrt(MU / this.radius() ** 3);
  }
  /** The pad turns with Kerbin, but only from launch: the Telemachus mock holds its rocket still until then. */
  padTime: () => number = () => this.ut();
  private theta() {
    return this.angle0 + this.omega() * (this.kind === "pad" ? this.padTime() : this.ut());
  }
  /** Position and velocity in KSP's zup frame. */
  zup(): { position: Vec3; velocity: Vec3 } {
    const r = this.radius(), th = this.theta(), v = this.omega() * r;
    if (this.kind === "orbit") {
      const at = (u: number, k: number): Vec3 => {
        const x = k * Math.cos(u), y = k * Math.sin(u) * Math.cos(RELAY_INC);
        return [x * Math.cos(RELAY_LAN) - y * Math.sin(RELAY_LAN), x * Math.sin(RELAY_LAN) + y * Math.cos(RELAY_LAN), k * Math.sin(u) * Math.sin(RELAY_INC)];
      };
      return { position: at(th, r), velocity: at(th + Math.PI / 2, v) };
    }
    return { position: [r * Math.cos(th), r * Math.sin(th), 0], velocity: [-v * Math.sin(th), v * Math.cos(th), 0] };
  }
  situation() {
    return this.kind === "pad" ? "preLaunch" : "orbiting";
  }
  flight(frame: "surface" | "body"): FlightData {
    const alt = this.radius() - R;
    const v = this.omega() * this.radius();
    const srf = this.kind === "pad" ? 0 : v - ((2 * Math.PI) / SIDEREAL) * this.radius();
    void frame;
    let latitude = -0.097, longitude = -74.55;
    if (this.kind === "orbit") {
      const [x, y, z] = this.zup().position;
      const lon = Math.atan2(y, x) / RAD - (360 / SIDEREAL) * this.padTime() + PAD_LON;
      latitude = Math.asin(z / this.radius()) / RAD;
      longitude = ((((lon + 180) % 360) + 360) % 360) - 180;
    }
    return {
      meanAltitude: alt, surfaceAltitude: this.kind === "pad" ? 5 : alt, latitude, longitude,
      speed: srf, verticalSpeed: 0, gForce: this.kind === "pad" ? 1 : 0, mach: 0, dynamicPressure: 0,
      staticPressure: this.kind === "pad" ? 101325 : 0, atmosphereDensity: this.kind === "pad" ? 1.2 : 0,
      staticAirTemperature: this.kind === "pad" ? 290 : 4, totalAirTemperature: this.kind === "pad" ? 290 : 4,
      equivalentAirSpeed: 0, heading: this.heading, pitch: this.pitch, roll: this.roll,
    };
  }
  orbit(): OrbitData {
    const r = this.radius(), v = this.omega() * r, period = (2 * Math.PI) / this.omega();
    if (this.kind === "pad") return groundOrbit(r, this.theta());
    const ta = ((this.theta() % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    return { speed: v, apoapsisAltitude: r - R, periapsisAltitude: r - R, timeToApoapsis: period / 2, timeToPeriapsis: period / 2, inclination: RELAY_INC, eccentricity: 0, semiMajorAxis: r, period, argumentOfPeriapsis: 0, longitudeOfAscendingNode: RELAY_LAN, trueAnomaly: ta };
  }
  stateVectors() {
    const z = this.zup();
    const k = (a: Vec3): Vec3 => [a[0], a[2], a[1]];
    return { position: k(z.position), velocity: k(z.velocity) };
  }
  activateNextStage() {
    this.stage = Math.max(0, this.stage - 1);
    console.log(`  ▲ kRPC STAGE on ${this.name}`);
  }
  currentStage() { return this.stage; }
  mass() { return this.kind === "pad" ? 24000 : 1200; }
  met() { return 0; }
  crewCount() { return this.kind === "pad" ? 1 : 0; }
  crewCapacity() { return this.kind === "pad" ? 1 : 0; }
  biome() { return this.kind === "pad" ? "LaunchPad" : "Water"; }
  deltaV() { return this.kind === "pad" ? 3400 : 250; }
  vacuumDeltaV() { return this.kind === "pad" ? 3900 : 250; }
  burnTime() { return this.kind === "pad" ? 140 : 60; }
  resources(): Record<string, [number, number]> {
    if (this.partsSim) return partsTotals(this.partsSim);
    return this.kind === "pad"
      ? { LiquidFuel: [1440, 1440], Oxidizer: [1760, 1760], ElectricCharge: [150, 150] }
      : { ElectricCharge: [400, 400], MonoPropellant: [30, 30] };
  }
  comms() {
    return this.partsSim ? partsComms(this.partsSim) : { canCommunicate: true, signalStrength: this.kind === "pad" ? 1 : 0.8, signalDelay: 0 };
  }
  /** 0..1 sunlight: a 100 km orbit spends about a third of each lap in Kerbin's shadow. */
  sunlight(): number {
    if (this.kind === "pad") return 1;
    const a = ((this.theta() % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    return a > Math.PI * 0.7 && a < Math.PI * 1.3 ? 0 : 1;
  }
}


/**
 * A rover on the grass near the pad, driven by KSP's wheel inputs (wheelThrottle +1 forward, wheelSteering +1
 * left) like a car. Rolling hills give it pitch and roll to show on the attitude indicator. Pitch/yaw/roll
 * input only twitches it, as reaction wheels would.
 */
export class RoverCraft implements MockCraft {
  type = "rover";
  body = "Kerbin";
  physicsRange = 0;
  control: ControlData = {
    throttle: 0, wheelThrottle: 0, wheelSteering: 0, pitch: 0, yaw: 0, roll: 0, right: 0, up: 0, forward: 0,
    sas: false, rcs: false, gear: true, brakes: true, lights: false, abort: false, precisionMode: false,
    sasMode: "stabilityAssist", actionGroups: Array.from({ length: 10 }, () => false),
  };
  /** Metres east and north of the launch pad. */
  east = -180;
  north = 60;
  heading = 90;
  /** Signed: + forward. */
  speed = 0;
  odometer = 0;
  partsSim = new MockPartsSim(roverParts());
  private vSpeed = 0;
  private lastAlt = 0;

  constructor(
    readonly name: string,
    private readonly packed: () => boolean,
    /** Seconds the pad has been turning with Kerbin (0 until the rocket launches, as in the Telemachus mock). */
    private readonly padTime: () => number,
  ) {
    this.lastAlt = this.alt();
    // one kerbal aboard: breathes oxygen out of the cabin, the scrubber turns CO2 back into it
    this.partsSim.crewLoad = { Oxygen: 0.0055, Food: 0.00025, Water: 0.00035, CarbonDioxide: -0.0055 };
  }

  /** Rolling hills: terrain height (m above the pad) at a point. */
  static terrain(e: number, n: number) {
    return 6 * Math.sin(e / 70) + 4 * Math.cos(n / 55) + 1.5 * Math.sin((e + n) / 23);
  }
  private alt() {
    return 70 + RoverCraft.terrain(this.east, this.north);
  }
  /** Ground slope along and across the heading (degrees): nose up positive, right side down positive. */
  private slopes() {
    const h = this.heading * RAD;
    const f = [Math.sin(h), Math.cos(h)]; // east, north
    const r = [Math.cos(h), -Math.sin(h)];
    const d = 1;
    const at = (de: number, dn: number) => RoverCraft.terrain(this.east + de, this.north + dn);
    const along = (at(f[0] * d, f[1] * d) - at(-f[0] * d, -f[1] * d)) / (2 * d);
    const across = (at(r[0] * d, r[1] * d) - at(-r[0] * d, -r[1] * d)) / (2 * d);
    return { pitch: (Math.atan(along) * 180) / Math.PI, rightUp: (Math.atan(across) * 180) / Math.PI };
  }

  step(dt: number) {
    if (dt <= 0) return;
    const c = this.control;
    if (this.packed()) {
      this.partsSim.step(dt);
      return;
    }
    this.partsSim.step(dt, { ElectricCharge: Math.abs(c.wheelThrottle) * 1.2 });
    const powered = this.partsSim.powered();
    const wheel = powered && this.partsSim.parts.some((p) => p.wheel?.active && !p.wheel.broken);
    // Motor: up to 2.5 m/s² at full throttle, top speed ~14 m/s; rolling and air drag; brakes 6 m/s².
    let a = powered ? c.wheelThrottle * 2.5 : 0;
    a -= this.speed * 0.04 + Math.sign(this.speed) * 0.15;
    a -= 9.81 * Math.sin(this.slopes().pitch * RAD) * 0.6; // hills
    if (c.brakes) a -= Math.sign(this.speed) * 6;
    const before = this.speed;
    this.speed += a * dt;
    if ((c.brakes || c.wheelThrottle === 0) && Math.sign(this.speed) !== Math.sign(before) && before !== 0) this.speed = 0;
    if (Math.abs(this.speed) < 0.05 && (c.brakes || c.wheelThrottle === 0)) this.speed = 0;
    this.speed = Math.max(-5, Math.min(14, this.speed));
    // Steering: wheels turn the rover in proportion to speed (+1 = left = heading decreases).
    const yawRate = -c.wheelSteering * 28 * Math.min(1, Math.abs(this.speed) / 4) * Math.sign(this.speed) / (1 + Math.abs(this.speed) * 0.05);
    // Reaction wheels only nudge it in place.
    this.heading = (this.heading + (yawRate + (wheel ? c.yaw * 4 : 0)) * dt + 360) % 360;
    const h = this.heading * RAD;
    this.east += Math.sin(h) * this.speed * dt;
    this.north += Math.cos(h) * this.speed * dt;
    this.odometer += Math.abs(this.speed * dt);
    const alt = this.alt();
    this.vSpeed = (alt - this.lastAlt) / dt;
    this.lastAlt = alt;
    const lamp = this.partsSim.parts.find((p) => p.tag === "lights")?.light;
    if (lamp) lamp.active = c.lights;
    if (Math.abs(this.speed) > 0.5 && Math.abs(c.wheelThrottle) > 0.05 && Math.random() < dt * 0.2) {
      console.log(`  ▲ kRPC ${this.name}: ${this.speed.toFixed(1)} m/s hdg ${this.heading.toFixed(0)}°`);
    }
  }

  situation() {
    return "landed";
  }
  flight(): FlightData {
    const sl = this.slopes();
    return {
      meanAltitude: this.alt(), surfaceAltitude: 0.6, latitude: -0.0972 + (this.north / R) * (180 / Math.PI),
      longitude: -74.5577 + (this.east / R) * (180 / Math.PI), speed: Math.abs(this.speed), verticalSpeed: this.vSpeed,
      gForce: 1, mach: Math.abs(this.speed) / 340, dynamicPressure: 0.5 * 1.2 * this.speed ** 2,
      staticPressure: 101325, atmosphereDensity: 1.2, staticAirTemperature: 290, totalAirTemperature: 290,
      equivalentAirSpeed: Math.abs(this.speed), heading: this.heading, pitch: sl.pitch,
      roll: -sl.rightUp, // kRPC roll: + = bank right (right side down)
    };
  }
  orbit(): OrbitData {
    return groundOrbit(R + this.alt(), this.east / R + ((2 * Math.PI) / SIDEREAL) * this.padTime());
  }
  /** KSP's zup frame, like the other mock craft: equatorial, east = + angle, north = +z. */
  zup(): { position: Vec3; velocity: Vec3 } {
    const r = R + this.alt();
    const th = this.east / R + ((2 * Math.PI) / SIDEREAL) * this.padTime();
    return { position: [r * Math.cos(th), r * Math.sin(th), this.north], velocity: [0, 0, 0] };
  }
  stateVectors() {
    const z = this.zup();
    const k = (a: Vec3): Vec3 => [a[0], a[2], a[1]];
    return { position: k(z.position), velocity: k(z.velocity) };
  }
  activateNextStage() {}
  currentStage() { return 0; }
  mass() { return 3200; }
  met() { return 0; }
  crewCount() { return 1; }
  crewCapacity() { return 2; }
  biome() { return "Grasslands"; }
  deltaV() { return 0; }
  vacuumDeltaV() { return 0; }
  burnTime() { return 0; }
  resources(): Record<string, [number, number]> {
    return partsTotals(this.partsSim);
  }
  comms() {
    return partsComms(this.partsSim);
  }
}

/** Vessel-level resource totals (flow-enabled parts), as kRPC's Vessel.resources reports them. */
function partsTotals(ps: MockPartsSim): Record<string, [number, number]> {
  return Object.fromEntries(ps.names().map((n) => {
    const t = ps.total(n);
    return [n, [t.amount, t.max]];
  }));
}

/** Link quality from the antennas that work: a dish is strong, an omni weak, none (or no charge) is no link. */
function partsComms(ps: MockPartsSim) {
  const working = ps.powered() ? ps.parts.filter((p) => p.antenna && (p.antenna.deployed || !p.antenna.deployable)) : [];
  const strength = working.reduce((a, p) => Math.max(a, /HG|dish|relay/i.test(p.title + p.tag) ? 0.88 : 0.4), 0);
  return { canCommunicate: strength > 0, signalStrength: strength, signalDelay: 0 };
}

export type MockWorldX = MockWorld & {
  tick(dt: number): void;
  /** Craft position in KSP's zup frame (body centre origin), as packed() and the JRTI mock use it. */
  zupOf(i: number): Vec3;
};

export function createMockWorld(sim: SimAccess): MockWorldX {
  const s = sim.state;
  const sim0 = simCraft(sim);
  // In the zup frame craft 0 starts at angle 0 (the Telemachus mock's o.pos = [y, x, 0] = [R, 0, 0]) and the
  // ground turns counter-clockwise with Kerbin.
  const startUT = Number(s.ut) || 0;
  const orbitRate = Math.sqrt(MU / (R + 100000) ** 3);
  const world: MockWorldX = {
    crafts: [],
    active: 0,
    ut: () => Number(s.ut),
    get paused() { return !!s.paused; },
    set paused(v: boolean) { s.paused = v; },
    nodes: () => (s.nodes as { UT: number; dv: Vec3 }[] | undefined) ?? [],
    get target() { return (s.target as MockWorld["target"]) ?? null; },
    set target(v) { s.target = v; },
    get warpIndex() { return Number(s.warpIndex) || 0; },
    set warpIndex(v: number) { s.warpIndex = v; },
    // Kerbin starts turning at launch, like the pads
    rotationAngle: (body) => (body === "Kerbin" ? -PAD_LON + (360 / SIDEREAL) * pad2.padTime() : ((360 * Number(s.ut)) / mockBody(body).rotation) % 360),
    zupOf: (j) => {
      const c = world.crafts[j];
      if (c instanceof SimpleCraft || c instanceof RoverCraft) return c.zup().position;
      return [s.y, s.x, 0];
    },
    packed: (i) => {
      if (i === world.active) return false;
      const a = world.zupOf(i), b = world.zupOf(world.active);
      const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      const c = world.crafts[i];
      const range = c.physicsRange || (c.situation() === "orbiting" ? 350 : 2250);
      return d > range;
    },
    tick(dt) {
      for (const c of world.crafts) if (c instanceof SimpleCraft || c instanceof RoverCraft) c.step(dt);
    },
  };
  // Second rocket: on a pad about 300 m east of craft 0's, turning with Kerbin.
  const pad2 = new SimpleCraft("Kerbal X-2", "pad", () => Number(s.ut), 300 / (R + 75), () => world.packed(1));
  pad2.padTime = () => (s.launched ? Number(s.ut) - Number(s.launchUT) : 0);
  // Relay satellite: 100 km circular orbit at 51.6°, starting a little ahead of the launch site.
  const relay = new SimpleCraft("Relay Sat 1", "orbit", () => Number(s.ut), 0.02 - orbitRate * startUT, () => world.packed(2));
  relay.padTime = pad2.padTime;
  // Rover on the grass 190 m west of the pad.
  const rover = new RoverCraft("Rover R-1", () => world.packed(3), () => (s.launched ? Number(s.ut) - Number(s.launchUT) : 0));
  pad2.partsSim = new MockPartsSim(kerbalX2Parts());
  relay.partsSim = new MockPartsSim(relayParts(), () => relay.sunlight());
  world.crafts.push(sim0, pad2, relay, rover);
  return world;
}
