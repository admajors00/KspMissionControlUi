/**
 * The craft the mock kRPC server serves. Craft 0 is the Telemachus mock's own simulated rocket, read through
 * its Telemachus keys and converted to kRPC units; craft 1 and 2 are simpler craft so that two browsers can
 * each follow and fly a different one.
 */
import type { ControlData, FlightData, MockCraft, MockWorld, OrbitData, Vec3 } from "./krpc";

const R = 600000;
const MU = 3.5316e12;
const SIDEREAL = 21549.425;
const RAD = Math.PI / 180;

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
    throttle: 0, pitch: 0, yaw: 0, roll: 0, right: 0, up: 0, forward: 0,
    sas: false, rcs: false, gear: true, brakes: false, lights: false, abort: false, precisionMode: false,
    sasMode: "stabilityAssist", actionGroups: Array.from({ length: 10 }, () => false),
  };
  heading = 90;
  pitch: number;
  roll = 90; // VAB-style roll on the pad, like craft 0
  stage = 1;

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

  /** Integrate attitude from the control inputs (20/20/30 deg/s), unless on rails. */
  step(dt: number) {
    if (this.packed()) return;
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
    return {
      meanAltitude: alt, surfaceAltitude: this.kind === "pad" ? 5 : alt, latitude: -0.097, longitude: -74.55,
      speed: srf, verticalSpeed: 0, gForce: this.kind === "pad" ? 1 : 0, mach: 0, dynamicPressure: 0,
      staticPressure: this.kind === "pad" ? 101325 : 0, atmosphereDensity: this.kind === "pad" ? 1.2 : 0,
      staticAirTemperature: this.kind === "pad" ? 290 : 4, totalAirTemperature: this.kind === "pad" ? 290 : 4,
      equivalentAirSpeed: 0, heading: this.heading, pitch: this.pitch, roll: this.roll,
    };
  }
  orbit(): OrbitData {
    const r = this.radius(), v = this.omega() * r, period = (2 * Math.PI) / this.omega();
    if (this.kind === "pad") {
      return { speed: v, apoapsisAltitude: 75, periapsisAltitude: -R + 1, timeToApoapsis: 0, timeToPeriapsis: 0, inclination: 0, eccentricity: 1, semiMajorAxis: R / 2, period: 0, argumentOfPeriapsis: 0, longitudeOfAscendingNode: 0, trueAnomaly: Math.PI };
    }
    const ta = ((this.theta() % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    return { speed: v, apoapsisAltitude: r - R, periapsisAltitude: r - R, timeToApoapsis: period / 2, timeToPeriapsis: period / 2, inclination: 0, eccentricity: 0, semiMajorAxis: r, period, argumentOfPeriapsis: 0, longitudeOfAscendingNode: 0, trueAnomaly: ta };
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
    return this.kind === "pad"
      ? { LiquidFuel: [1440, 1440], Oxidizer: [1760, 1760], ElectricCharge: [150, 150] }
      : { ElectricCharge: [400, 400], MonoPropellant: [30, 30] };
  }
  comms() { return { canCommunicate: true, signalStrength: this.kind === "pad" ? 1 : 0.8, signalDelay: 0 }; }
}

export function createMockWorld(sim: SimAccess): MockWorld & { tick(dt: number): void } {
  const s = sim.state;
  const sim0 = simCraft(sim);
  // In the zup frame craft 0 starts at angle 0 (the Telemachus mock's o.pos = [y, x, 0] = [R, 0, 0]) and the
  // ground turns counter-clockwise with Kerbin.
  const startUT = Number(s.ut) || 0;
  const orbitRate = Math.sqrt(MU / (R + 100000) ** 3);
  const world: MockWorld & { tick(dt: number): void } = {
    crafts: [],
    active: 0,
    ut: () => Number(s.ut),
    get paused() { return !!s.paused; },
    set paused(v: boolean) { s.paused = v; },
    get warpIndex() { return Number(s.warpIndex) || 0; },
    set warpIndex(v: number) { s.warpIndex = v; },
    packed: (i) => {
      if (i === world.active) return false;
      const pos = (j: number): Vec3 => {
        const c = world.crafts[j];
        if (c instanceof SimpleCraft) return c.zup().position;
        return [s.y, s.x, 0];
      };
      const a = pos(i), b = pos(world.active);
      const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      const c = world.crafts[i];
      const range = c.physicsRange || (c.situation() === "orbiting" ? 350 : 2250);
      return d > range;
    },
    tick(dt) {
      for (const c of world.crafts) if (c instanceof SimpleCraft) c.step(dt);
    },
  };
  // Second rocket: on a pad about 300 m east of craft 0's, turning with Kerbin.
  const pad2 = new SimpleCraft("Kerbal X-2", "pad", () => Number(s.ut), 300 / (R + 75), () => world.packed(1));
  pad2.padTime = () => (s.launched ? Number(s.ut) - Number(s.launchUT) : 0);
  // Relay satellite: 100 km circular orbit, starting a little ahead of the launch site.
  const relay = new SimpleCraft("Relay Sat 1", "orbit", () => Number(s.ut), 0.02 - orbitRate * startUT, () => world.packed(2));
  world.crafts.push(sim0, pad2, relay);
  return world;
}
