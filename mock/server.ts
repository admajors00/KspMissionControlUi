/**
 * Telemachus mock ground-test server.
 * Speaks the same `/datalink` WebSocket protocol as the plugin and flies a toy 2D ascent around Kerbin.
 *
 *   npm run mock               # ws://localhost:8085/datalink
 *   PORT=9000 npm run mock
 *
 * Emulate signal states (p.paused codes) while it runs:
 *   type 0..5 + Enter on stdin, or GET http://localhost:8085/mock/paused/2
 * Skip the ascent: GET http://localhost:8085/mock/orbit (or /mock/orbit/150000 for another altitude) puts the craft
 * in a circular orbit. /mock/orbit?rendezvous puts it on Relay Sat 1's height, a few km from meeting it where the
 * orbits cross.
 */
import http from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MOCK_BODIES, type MockTarget, startKrpcMock } from "./krpc";
import { mockBody, mockBodyOrbit, mockGM } from "./bodies";
import { createMockWorld } from "./krpcWorld";
import { startJrtiMock } from "./jrti";

const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
/** Telemachus's own extension → MIME table (IOPageResponsibility.cs); anything else is sent without one. */
const TELEMACHUS_MIME: Record<string, string> = {
  ".html": "text/html", ".css": "text/css", ".js": "application/x-javascript", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff": "application/font-woff", ".ttf": "application/font-sfnt",
};

const PORT = Number(process.env.PORT ?? 8085);
const MU = 3.5316e12;
const R = 600000;
const ATMO = 70000;
const WARP = [1, 5, 10, 50, 100, 1000, 10000, 100000];

// ---------- vessel state ----------
interface Stage {
  fuel: number;
  maxFuel: number;
  thrust: number; // kN
  isp: number;
  dry: number; // t
}
const stagesInit = (): Stage[] => [
  { fuel: 0, maxFuel: 0, thrust: 0, isp: 0, dry: 1.2 }, // stage 0: capsule + chute
  { fuel: 4, maxFuel: 4, thrust: 60, isp: 345, dry: 1.0 }, // stage 1: upper
  { fuel: 18, maxFuel: 18, thrust: 400, isp: 290, dry: 3.0 }, // stage 2: booster
  { fuel: 0, maxFuel: 0, thrust: 0, isp: 0, dry: 0 }, // stage 3: launch clamps (stage once to ignite)
];

const s = {
  ut: 5000,
  launchUT: 5000,
  x: 0,
  y: R + 75, // position (m), y up from planet center
  vx: 174.9, // Kerbin surface rotation
  vy: 0,
  throttle: 0,
  stages: stagesInit(),
  stage: 3,
  sas: false,
  rcs: false,
  gear: true,
  brake: true,
  light: false,
  abort: false,
  precision: false,
  ag: Array(11).fill(false) as boolean[],
  sasMode: "StabilityAssist",
  warpIndex: 0,
  paused: false,
  signal: 0,
  fbw: false,
  att: [0, 0, 0],
  nodes: [] as { UT: number; dv: [number, number, number] }[],
  /** KSP's target, shared with the kRPC mock (see MockWorld.target). */
  target: null as MockTarget | null,
  heading: 90,
  pitch: 90,
  // A VAB rocket on KSP's pad sits rolled so its "top" faces south (Telemachus reports roll -90)
  roll: 90,
  manual: false,
  ec: 150,
  launched: false,
  partTemp: 290,
};

// MOCK_ORBIT=<km> starts the craft coasting on a circular orbit that high, to try the maps and maneuvers without flying there
const START_ORBIT = Number(process.env.MOCK_ORBIT) * 1000;
if (START_ORBIT > 0) Object.assign(s, { y: R + START_ORBIT, vx: Math.sqrt(MU / (R + START_ORBIT)), launched: true, gear: false });

const mass = () => s.stages.slice(0, s.stage + 1).reduce((m, st) => m + st.dry + st.fuel, 0);
const r = () => Math.hypot(s.x, s.y);
const altitude = () => r() - R;

function orbit() {
  const rr = r();
  const v2 = s.vx * s.vx + s.vy * s.vy;
  const energy = v2 / 2 - MU / rr;
  const h = s.x * s.vy - s.y * s.vx;
  const sma = -MU / (2 * energy);
  const ex = (s.vy * h) / MU - s.x / rr;
  const ey = (-s.vx * h) / MU - s.y / rr;
  const ecc = Math.hypot(ex, ey);
  // Angles in KSP's orbit frame, which swaps the mock's axes (see o.pos), so that eastward is prograde
  const peAng = Math.atan2(ex, ey);
  const argPe = ((peAng * 180) / Math.PI + 360) % 360;
  const ta = ((((Math.atan2(s.x, s.y) - peAng) * 180) / Math.PI) % 360 + 360) % 360;
  const ApR = sma * (1 + ecc);
  const PeR = sma * (1 - ecc);
  const period = ecc < 1 ? 2 * Math.PI * Math.sqrt(sma ** 3 / MU) : Infinity;
  const n = ecc < 1 ? Math.sqrt(MU / sma ** 3) : 0;
  const taR = (ta * Math.PI) / 180;
  const E = 2 * Math.atan(Math.sqrt((1 - ecc) / (1 + ecc)) * Math.tan(taR / 2));
  let M = E - ecc * Math.sin(E);
  if (M < 0) M += 2 * Math.PI;
  const tPe = ecc < 1 ? (2 * Math.PI - M) / n : NaN;
  let tAp = ecc < 1 ? (Math.PI - M) / n : NaN;
  if (tAp < 0) tAp += period;
  return { sma, ecc, argPe, ta, ApA: ApR - R, PeA: PeR - R, period, tAp, tPe, speed: Math.sqrt(v2) };
}

function atmo(alt: number) {
  if (alt > ATMO) return { p: 0, rho: 0, T: 4 };
  const p = 101.325 * Math.exp(-alt / 5600);
  return { p, rho: 1.225 * Math.exp(-alt / 5600), T: 288 - alt * 0.0035 };
}

// ---------- physics ----------
let lastTick = Date.now();
function tick() {
  const now = Date.now();
  const realDt = Math.min(0.2, (now - lastTick) / 1000);
  lastTick = now;
  if (s.paused) return;
  const warp = WARP[s.warpIndex] ?? 1;
  const steps = Math.min(200, Math.ceil(warp));
  const dt = (realDt * warp) / steps;
  for (let i = 0; i < steps; i++) step(dt);
  krpcWorld?.tick(realDt * warp);
  s.ut += realDt * warp;
}

function step(dt: number) {
  const alt = altitude();
  const st = s.stages[s.stage];
  const m = mass() * 1000;
  // pitch program: vertical until 1 km, then gravity turn to horizontal by 45 km
  const autoPitch = alt < 1000 ? 90 : Math.max(0, 90 - ((alt - 1000) / 44000) * 90);
  if (s.sasMode === "Prograde" && s.sas) s.pitch = flightPathAngle();
  else if (s.fbw) s.pitch = Math.max(-90, Math.min(90, s.pitch + s.att[0] * 20 * dt));
  else if (s.launched && !s.manual) s.pitch = autoPitch; // the mock's autopilot stops once you fly by wire
  // fly-by-wire: pitch/yaw/roll rates up to 20/20/30 deg/s
  if (s.fbw) {
    s.heading = (s.heading + s.att[1] * 20 * dt + 360) % 360;
    s.roll = ((s.roll + s.att[2] * 30 * dt + 540) % 360) - 180;
  }

  let ax = 0, ay = 0;
  let burning = 0;
  if (st && st.fuel > 0 && s.throttle > 0 && s.signal === 0) {
    const thrust = st.thrust * 1000 * s.throttle;
    const flow = thrust / (st.isp * 9.81) / 1000; // t/s
    st.fuel = Math.max(0, st.fuel - flow * dt);
    burning = thrust;
    // thrust direction: pitch above local horizon, eastward
    const up = [s.x / r(), s.y / r()];
    const east = [up[1], -up[0]];
    const pr = (s.pitch * Math.PI) / 180;
    ax += (thrust / m) * (Math.sin(pr) * up[0] + Math.cos(pr) * east[0]);
    ay += (thrust / m) * (Math.sin(pr) * up[1] + Math.cos(pr) * east[1]);
    if (!s.launched && thrust / m > 9.81) {
      s.launched = true;
      s.launchUT = s.ut;
    }
  }
  if (!s.launched) {
    s.ec = Math.min(150, s.ec + dt);
    return;
  }
  const rr = r();
  ax += (-MU * s.x) / rr ** 3;
  ay += (-MU * s.y) / rr ** 3;
  // drag relative to rotating atmosphere (approx)
  const a = atmo(alt);
  if (a.rho > 0) {
    const vSurf = surfaceVel();
    const sp = Math.hypot(vSurf[0], vSurf[1]);
    const drag = 0.5 * a.rho * sp * sp * 0.008 * mass();
    ax -= (drag / m) * (vSurf[0] / (sp || 1));
    ay -= (drag / m) * (vSurf[1] / (sp || 1));
    s.partTemp += (0.5 * a.rho * sp ** 3 * 1e-6 - (s.partTemp - 290) * 0.05) * dt;
  } else s.partTemp += (290 - s.partTemp) * 0.02 * dt;
  s.vx += ax * dt;
  s.vy += ay * dt;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.ec = Math.max(0, s.ec - (0.05 + (s.light ? 0.3 : 0)) * dt);
  if (altitude() < 0) {
    // splashdown / crash: stop on surface
    const k = R / r();
    s.x *= k;
    s.y *= k;
    s.vx = s.vy = 0;
    s.launched = false;
    s.throttle = 0;
  }
  void burning;
}

function surfaceVel(): [number, number] {
  const omega = (2 * Math.PI) / 21549.425;
  return [s.vx - omega * s.y, s.vy + omega * s.x];
}
function flightPathAngle() {
  const up = [s.x / r(), s.y / r()];
  const v = Math.hypot(s.vx, s.vy) || 1;
  return (Math.asin((s.vx * up[0] + s.vy * up[1]) / v) * 180) / Math.PI;
}

setInterval(tick, 50);

// ---------- API ----------
class Unknown extends Error {}
const paused = () => s.signal;

function dvStage(i: number) {
  const st = s.stages[i];
  const above = s.stages.slice(0, i).reduce((m, x) => m + x.dry + x.fuel, 0);
  const m0 = above + st.dry + st.fuel;
  const m1 = above + st.dry;
  const dv = st.isp ? st.isp * 9.81 * Math.log(m0 / m1) : 0;
  const twr = st.thrust ? st.thrust / (m0 * 9.81) : 0;
  const burn = st.thrust ? (st.fuel * 1000 * st.isp * 9.81) / (st.thrust * 1000) : 0;
  return { stage: i, deltaVVac: dv, deltaVASL: dv * 0.85, deltaVActual: dv, thrustVac: st.thrust, TWRVac: twr, TWRASL: twr, TWRActual: twr, ispVac: st.isp, burnTime: burn, stageMass: m0, dryMass: m1, fuelMass: st.fuel, startMass: m0, endMass: m1 };
}

function read(key: string, args: string[]): unknown {
  const o = orbit();
  const alt = altitude();
  const a = atmo(alt);
  const vs = surfaceVel();
  const up = [s.x / r(), s.y / r()];
  const vVert = s.vx * up[0] + s.vy * up[1];
  const srf = Math.hypot(vs[0], vs[1]);
  const fGate = (v: unknown) => (paused() ? paused() : v);
  const resMap: Record<string, [number, number]> = {
    LiquidFuel: [s.stages.slice(1, s.stage + 1).reduce((m, x) => m + x.fuel * 90, 0), s.stages.slice(1, s.stage + 1).reduce((m, x) => m + x.maxFuel * 90, 0)],
    Oxidizer: [s.stages.slice(1, s.stage + 1).reduce((m, x) => m + x.fuel * 110, 0), s.stages.slice(1, s.stage + 1).reduce((m, x) => m + x.maxFuel * 110, 0)],
    ElectricCharge: [s.ec, 150],
    MonoPropellant: [30, 30],
  };
  switch (key) {
    case "p.paused": return paused();
    case "a.version": return "1.12.0.0-mock";
    case "a.mods": return { far: false, mechjeb: MECHJEB_INSTALLED, scansat: false, rpm: false, realchute: false, kos: false, vesselview: VESSELVIEW_INSTALLED, astrogator: false, principia: false, kerbalism: false };
    case "a.physicsMode": return "patched_conics";
    case "a.api": return API_LIST;
    case "t.universalTime": return s.ut;
    case "t.currentRate": return WARP[s.warpIndex];
    case "t.currentRateIndex": return s.warpIndex;
    case "t.isPaused": return s.paused;
    case "v.name": return "Ground Test Vehicle";
    case "v.body": case "o.referenceBody": return "Kerbin";
    case "v.situationString": return !s.launched && alt < 100 ? "PRELAUNCH" : alt > ATMO ? (o.PeA > ATMO ? "ORBITING" : "SUB_ORBITAL") : "FLYING";
    case "v.altitude": return alt;
    case "v.heightFromTerrain": return alt - 70;
    case "v.lat": return 0.1;
    case "v.long": return ((((Math.atan2(s.x, s.y) - (s.ut - s.launchUT) * (2 * Math.PI / 21549.425)) * 180) / Math.PI - 74.5 + 540) % 360) - 180;
    case "v.surfaceSpeed": return srf;
    case "v.verticalSpeed": return vVert;
    case "v.obtSpeed": return o.speed;
    case "v.geeForce": return s.launched ? (s.throttle * (s.stages[s.stage]?.thrust ?? 0)) / (mass() * 9.81) + 0.0001 : 1;
    case "v.mass": return mass();
    case "v.mach": return srf / 340;
    case "v.dynamicPressurekPa": return (0.5 * a.rho * srf * srf) / 1000;
    case "v.staticPressurekPa": return a.p;
    case "v.atmosphericDensity": return a.rho;
    case "v.atmosphericTemperature": return a.T;
    case "v.externalTemperature": return a.T;
    case "v.indicatedAirSpeed": return srf * Math.sqrt(a.rho / 1.225);
    case "v.missionTime": return s.launched || alt > 200 ? s.ut - s.launchUT : 0;
    case "v.currentStage": return s.stage;
    case "v.crewCount": return 1;
    case "v.crewCapacity": return 1;
    case "v.biome": return alt < 200 ? "KSC" : "Shores";
    case "v.sasValue": return fGate(s.sas);
    case "v.rcsValue": return fGate(s.rcs);
    case "v.gearValue": return fGate(s.gear);
    case "v.brakeValue": return fGate(s.brake);
    case "v.lightValue": return fGate(s.light);
    case "v.abortValue": return fGate(s.abort);
    case "v.precisionControlValue": return fGate(s.precision);
    case "f.throttle": return fGate(s.throttle);
    case "f.sasMode": return fGate(s.sasMode);
    case "o.ApA": return o.ApA;
    case "o.PeA": return o.PeA;
    case "o.timeToAp": return o.tAp;
    case "o.timeToPe": return o.tPe;
    case "o.inclination": return 0.1;
    case "o.eccentricity": return o.ecc;
    case "o.sma": return o.sma;
    case "o.period": return o.period;
    case "o.argumentOfPeriapsis": return o.argPe;
    case "o.lan": return 0;
    case "o.trueAnomaly": return o.ta;
    case "o.maneuverNodes.count": return s.nodes.length;
    case "o.maneuverNodes": return s.nodes.map((n) => ({ UT: n.UT, deltaV: n.dv, PeA: o.PeA + n.dv[2] * 2000, ApA: o.ApA + n.dv[2] * 2000, inclination: 0, eccentricity: o.ecc, referenceBody: "Kerbin" }));
    case "n.heading": return s.heading;
    case "n.pitch": return s.pitch;
    // Telemachus reports roll as Unity eulerAngles.z: positive = left wing down. The mock keeps right-positive.
    case "n.roll": return -s.roll;
    // KSP orbit ("zup") frame, z = spin axis. The mock flies in the equatorial plane; swapping its 2D axes makes
    // an eastward trajectory have cross(pos, vel).z > 0, as KSP's prograde orbits do.
    case "o.pos": return [s.y, s.x, 0];
    case "o.vel": return [s.vy, s.vx, 0];
    case "dv.ready": return true;
    case "dv.stageCount": return s.stage + 1;
    case "dv.stages": return Array.from({ length: s.stage + 1 }, (_, i) => dvStage(i)).reverse();
    case "dv.totalDVVac": case "dv.totalDVActual": return Array.from({ length: s.stage + 1 }, (_, i) => dvStage(i).deltaVVac).reduce((a, b) => a + b, 0);
    case "dv.totalBurnTime": return Array.from({ length: s.stage + 1 }, (_, i) => dvStage(i).burnTime).reduce((a, b) => a + b, 0);
    case "r.resource": case "r.resourceCurrent": return resMap[args[0]]?.[0] ?? -1;
    case "r.resourceMax": case "r.resourceCurrentMax": return resMap[args[0]]?.[1] ?? -1;
    case "r.resourceNameList": return Object.keys(resMap);
    case "therm.hottestPartTemp": return fGate(s.partTemp);
    case "therm.hottestPartMaxTemp": return fGate(1200);
    case "therm.hottestPartTempRatio": return fGate(s.partTemp / 1200);
    case "therm.hottestPartName": return fGate("Mk1 Command Pod");
    case "therm.heatShieldTempCelsius": return fGate(s.partTemp - 273);
    case "land.timeToImpact": case "land.suicideBurnCountdown": case "land.speedAtImpact": {
      if (!s.launched || vVert >= 0) return fGate(NaN);
      const t = (vVert + Math.sqrt(vVert * vVert + 2 * 9.81 * alt)) / 9.81;
      if (key === "land.timeToImpact") return fGate(t);
      if (key === "land.speedAtImpact") return fGate(Math.abs(vVert) + 9.81 * t);
      return fGate(t - 10);
    }
    case "land.predictedLat": return fGate(0.1);
    case "land.predictedLon": return fGate(-70);
    case "comm.connected": return paused() !== 2 && paused() !== 3 && paused() !== 4;
    case "comm.signalStrength": return 0.92;
    case "comm.controlStateName": return "Full";
    case "comm.signalDelay": return 0;
    case "b.number": return MOCK_BODIES.length;
    case "b.name": {
      const name = MOCK_BODIES[Number(args[0])];
      if (name === undefined) throw new Unknown(key);
      return name;
    }
    case "tar.name": return s.target?.name ?? "";
    case "tar.type": return s.target ? (s.target.kind === "body" ? "CelestialBody" : "Vessel") : "";
    case "tar.distance": return targetDistance();
    case "tar.o.relativeVelocity": return s.target ? (s.target.kind === "vessel" ? 3.2 : 2200) : NaN;
  }
  const tar = /^tar\.o\./.test(key) ? targetOrbit() : null;
  if (tar) {
    const orbital: Record<string, number | string> = { "tar.o.orbitingBody": tar.body, "tar.o.sma": tar.sma, "tar.o.eccentricity": tar.ecc, "tar.o.inclination": tar.inc, "tar.o.lan": tar.lan, "tar.o.argumentOfPeriapsis": tar.argPe, "tar.o.trueAnomaly": tar.ta, "tar.o.PeA": tar.PeA };
    if (orbital[key] !== undefined) return orbital[key];
  }
  const ofBody = /^b\.(.+)$/.exec(key) && MOCK_BODIES[Number(args[0])];
  if (ofBody) {
    const b = mockBody(ofBody);
    const o = mockBodyOrbit(ofBody, s.ut);
    switch (key) {
      case "b.radius": return b.radius;
      case "b.maxAtmosphere": return b.atmo ?? 0;
      case "b.rotationPeriod": return b.rotation;
      case "b.rotationAngle": return krpcWorld.rotationAngle(ofBody);
      case "b.referenceBody": return o?.parent ?? ofBody;
      case "b.o.gravParameter": return mockGM(ofBody);
    }
    const orbital: Record<string, number | undefined> = { "b.o.sma": o?.sma, "b.o.eccentricity": o?.ecc, "b.o.inclination": o?.inc, "b.o.lan": o?.lan, "b.o.argumentOfPeriapsis": o?.argPe, "b.o.timeToPe": o?.timeToPe, "b.o.period": o?.period };
    if (orbital[key] !== undefined) return orbital[key];
  }
  const ag = /^v\.ag(\d+)Value$/.exec(key);
  if (ag) return fGate(s.ag[Number(ag[1])]);
  throw new Unknown(key);
}

const asBool = (a: string | undefined, cur: boolean) => (a === undefined ? !cur : a.toLowerCase() === "true");

function act(key: string, args: string[]): unknown {
  const gated = /^(f|mj|v\.set)/.test(key);
  if (gated && paused()) return paused();
  switch (key) {
    case "f.stage":
      if (s.stage > 0) {
        s.stage--;
        if (!s.launched && s.stages[s.stage].thrust) s.throttle = s.throttle || 0;
      }
      return 0;
    case "f.setThrottle": s.throttle = Math.max(0, Math.min(1, Number(args[0]))); return 0;
    case "f.throttleFull": s.throttle = 1; return 0;
    case "f.throttleZero": s.throttle = 0; return 0;
    case "f.throttleUp": s.throttle = Math.min(1, s.throttle + 0.1); return 0;
    case "f.throttleDown": s.throttle = Math.max(0, s.throttle - 0.1); return 0;
    case "f.sas": s.sas = asBool(args[0], s.sas); return 0;
    case "f.rcs": s.rcs = asBool(args[0], s.rcs); return 0;
    case "f.gear": s.gear = asBool(args[0], s.gear); return 0;
    case "f.brake": s.brake = asBool(args[0], s.brake); return 0;
    case "f.light": s.light = asBool(args[0], s.light); return 0;
    case "f.precisionControl": s.precision = asBool(args[0], s.precision); return 0;
    case "f.abort": s.abort = asBool(args[0], s.abort); s.throttle = 0; return 0;
    case "f.setSASMode": s.sasMode = args[0]; return false;
    case "t.timeWarp": s.warpIndex = Math.max(0, Math.min(WARP.length - 1, Number(args[0]) | 0)); return false;
    case "t.pause": s.paused = true; return false;
    case "t.unpause": s.paused = false; return false;
    case "t.quickSave": return false;
    case "t.quickLoad": case "t.revertToLaunch": case "t.revertToEditor": reset(); return false;
    case "m.toggleMapView": return false;
    case "v.setFbW": s.fbw = Number(args[0]) === 1; if (s.fbw) s.manual = true; return 0;
    case "v.setAttitude": s.att = args.map(Number); return 0;
    case "v.setPitchYawRollXYZ": {
      const v = args.map(Number);
      s.att = v.slice(0, 3);
      if (v.slice(3).some((x) => x !== 0)) console.log(`  ▲ RCS translate X=${v[3]} Y=${v[4]} Z=${v[5]}`);
      return 0;
    }
    case "v.setTranslation": return 0;
    case "o.addManeuverNode": s.nodes.push({ UT: Number(args[0]), dv: [Number(args[1]), Number(args[2]), Number(args[3])] }); s.nodes.sort((a, b) => a.UT - b.UT); return null;
    case "o.removeManeuverNode": s.nodes.splice(Number(args[0]), 1); return null;
    case "o.updateManeuverNode": {
      const n = s.nodes[Number(args[0])];
      if (!n) return null;
      Object.assign(n, { UT: Number(args[1]), dv: [Number(args[2]), Number(args[3]), Number(args[4])] });
      s.nodes.sort((a, b) => a.UT - b.UT);
      return null;
    }
    case "tar.clearTarget": s.target = null; return false;
    case "tar.setTargetBody": {
      const name = MOCK_BODIES[Number(args[0])];
      if (name === undefined) return false;
      s.target = name === "Kerbin" ? null : { kind: "body", name }; // the craft orbits Kerbin: KSP won't target it
      return true;
    }
  }
  const ag = /^f\.ag(\d+)$/.exec(key);
  if (ag) {
    const i = Number(ag[1]);
    s.ag[i] = asBool(args[0], s.ag[i]);
    return 0;
  }
  if (key.startsWith("mj.")) return 0;
  return undefined;
}

function reset() {
  Object.assign(s, { x: 0, y: R + 75, vx: 174.9, vy: 0, throttle: 0, stages: stagesInit(), stage: 3, launched: false, nodes: [], abort: false, pitch: 90, roll: 90, heading: 90, fbw: false, manual: false, att: [0, 0, 0], warpIndex: 0, partTemp: 290 });
}

function parse(api: string): [string, string[]] {
  const i = api.indexOf("[");
  if (i < 0) return [api, []];
  return [api.slice(0, i), api.slice(i + 1, api.lastIndexOf("]")).split(",")];
}

/** The target's orbit as Telemachus's tar.o.* keys give it (degrees). */
function targetOrbit() {
  const t = s.target;
  if (!t) return null;
  const DEG = 180 / Math.PI;
  if (t.kind === "vessel") {
    const o = krpcWorld.crafts[t.craft].orbit();
    return { body: "Kerbin", sma: o.semiMajorAxis, ecc: o.eccentricity, inc: o.inclination * DEG, lan: o.longitudeOfAscendingNode * DEG, argPe: o.argumentOfPeriapsis * DEG, ta: o.trueAnomaly * DEG, PeA: o.periapsisAltitude };
  }
  const o = mockBodyOrbit(t.name, s.ut);
  if (!o) return null;
  return { body: o.parent, sma: o.sma, ecc: o.ecc, inc: o.inc, lan: o.lan, argPe: o.argPe, ta: o.trueAnomaly, PeA: o.sma * (1 - o.ecc) - mockBody(t.name).radius };
}

/** Target range: from the craft's position to the target craft (kRPC world) or a rough fixed distance for a body. */
function targetDistance(): number {
  const t = s.target;
  if (!t) return NaN;
  if (t.kind === "vessel") {
    const a = krpcWorld.zupOf(t.craft), b = krpcWorld.zupOf(krpcWorld.active);
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  }
  return { Sun: 13.6e9, Mun: 11.4e6, Minmus: 46.4e6 }[t.name] ?? 2e10;
}

function evaluate(api: string, isRun: boolean): { value?: unknown; unknown?: boolean } {
  const [key, args] = parse(api);
  if (isRun) {
    const v = act(key, args);
    if (v !== undefined) {
      console.log(`  ▲ RUN ${api} → ${JSON.stringify(v)}`);
      return { value: v };
    }
  }
  try {
    return { value: read(key, args) };
  } catch (e) {
    if (e instanceof Unknown) return { unknown: true };
    throw e;
  }
}

function jsonSafe(v: unknown): unknown {
  if (typeof v === "number" && !Number.isFinite(v)) return String(v);
  return v;
}

const API_LIST = [
  ...["v.altitude", "v.surfaceSpeed", "v.verticalSpeed", "v.obtSpeed", "v.geeForce", "v.mass", "v.mach", "o.ApA", "o.PeA", "o.sma", "o.eccentricity", "n.heading", "n.pitch", "n.roll", "t.universalTime", "p.paused"].map((k) => ({ apistring: k, name: `${k} (mock)`, units: "UNITLESS", plotable: true, isAction: false })),
  ...["f.stage", "f.setThrottle", "f.sas", "f.rcs", "f.gear", "f.setSASMode", "t.timeWarp", "o.addManeuverNode"].map((k) => ({ apistring: k, name: `${k} (mock)`, units: "UNITLESS", plotable: false, isAction: true })),
];

// ---------- HTTP + WS ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
  res.setHeader("Access-Control-Allow-Origin", "*");
  const m = /^\/mock\/paused\/(\d)$/.exec(url.pathname);
  if (m) {
    s.signal = Number(m[1]);
    console.log(`  ◆ p.paused = ${s.signal}`);
    res.end(`p.paused=${s.signal}\n`);
    return;
  }
  const up = /^\/mock\/orbit(?:\/(\d+))?$/.exec(url.pathname);
  if (up) {
    const alt = Number(up[1] ?? 100000);
    // keep the craft where it is round Kerbin (or, for a rendezvous, where it reaches the relay's line of nodes just
    // after it), at the new height, moving east at circular speed
    const relay = krpcWorld.crafts[2].orbit();
    const ang = url.searchParams.has("rendezvous") ? relay.longitudeOfAscendingNode + relay.trueAnomaly - 0.001 : Math.atan2(s.x, s.y);
    const rr = url.searchParams.has("rendezvous") ? relay.semiMajorAxis : R + alt, v = Math.sqrt(MU / rr);
    Object.assign(s, { x: rr * Math.sin(ang), y: rr * Math.cos(ang), vx: v * Math.cos(ang), vy: -v * Math.sin(ang), launched: true, throttle: 0, stage: Math.min(s.stage, 1), manual: true });
    if (s.launchUT === s.ut) s.launchUT = s.ut - 600;
    console.log(`  ◆ circular orbit at ${alt} m`);
    res.end(`orbit ${alt} m\n`);
    return;
  }
  if (url.pathname === "/telemachus/cameras") {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(MOCK_CAMERAS.map(([name, type]) => ({ name, type, url: `http://${req.headers.host}/telemachus/cameras/${name}` }))));
    return;
  }
  // Like Telemachus's IOPageResponsibility: files under PluginData/Telemachus are served at /telemachus/...
  // The packaged UI lives in mission-control/, so serve the built dist/ there with Telemachus's MIME table.
  if (url.pathname.startsWith("/telemachus/mission-control/")) {
    const rel = decodeURIComponent(url.pathname.slice("/telemachus/mission-control/".length)).replace(/\.\./g, "");
    const file = join(DIST, rel);
    if (rel && existsSync(file) && statSync(file).isFile()) {
      const mime = TELEMACHUS_MIME[extname(file)];
      if (mime) res.setHeader("Content-Type", mime);
      res.end(readFileSync(file));
    } else {
      res.statusCode = 404;
      res.end();
    }
    return;
  }
  if (url.pathname.startsWith("/telemachus/cameras/")) {
    const name = decodeURIComponent(url.pathname.slice("/telemachus/cameras/".length));
    if (name === VESSELVIEW_CAM && !VESSELVIEW_INSTALLED) {
      res.statusCode = 503; // like Telemachus without the VesselView mod
      res.end();
      return;
    }
    if (!MOCK_CAMERAS.some(([n]) => n === name)) {
      res.statusCode = 404;
      res.end("unknown camera");
      return;
    }
    res.setHeader("Content-Type", "image/svg+xml");
    res.setHeader("Cache-Control", "no-cache");
    res.end(cameraSvg(name));
    return;
  }
  if (url.pathname === "/telemachus/datalink") {
    const out: Record<string, unknown> = {};
    const unknown: string[] = [];
    for (const [alias, api] of url.searchParams) {
      const r = evaluate(api, false);
      if (r.unknown) unknown.push(api);
      else out[alias] = jsonSafe(r.value);
    }
    if (unknown.length) out.unknown = unknown;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(out));
    return;
  }
  res.statusCode = 404;
  res.end("not found");
});

/**
 * Mock cameras, named the way Telemachus names them: the flight camera, plus two Hullcam VDS parts, which
 * Telemachus exposes through RasterPropMonitor as "RPMCamera-<cameraIDPrefix><Camera ID>". Telemachus also always
 * lists "vesselview", whose snapshots fail (503) unless the VesselView mod is installed; the UI hides it unless
 * a.mods.vesselview is true. MOCK_VESSELVIEW=1 plays a game with VesselView installed.
 */
const NOSE_CAM = "RPMCamera-ExtCam1";
const ENGINE_CAM = "RPMCamera-ExtCam2";
const VESSELVIEW_CAM = "vesselview";
const VESSELVIEW_INSTALLED = process.env.MOCK_VESSELVIEW === "1";
/** MOCK_MECHJEB=0 plays a game without MechJeb: a.mods says so, and the UI should explain instead of failing. */
const MECHJEB_INSTALLED = process.env.MOCK_MECHJEB !== "0";
const MOCK_CAMERAS: [string, string][] = [
  ["TelemachusFlightCamera", "FlightCamera"],
  [NOSE_CAM, "RasterPropMonitor"],
  [ENGINE_CAM, "RasterPropMonitor"],
  [VESSELVIEW_CAM, "VesselView"],
];

function cameraSvg(name: string) {
  const alt = altitude();
  const sky = alt > ATMO ? "#000" : `hsl(205, 70%, ${Math.max(4, 55 - (alt / ATMO) * 50)}%)`;
  const stamp = `<text x="8" y="16" fill="#fff" font-family="monospace" font-size="10">MOCK ${name.toUpperCase()} ${new Date().toISOString().slice(11, 19)}</text>`;
  const flame = s.throttle > 0 && s.stages[s.stage]?.fuel > 0;
  if (name === NOSE_CAM) {
    // looking forward along the nose: horizon tilts with roll and slides with pitch
    const horizon = 128 + (s.pitch - 90) * 2.2;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <rect width="256" height="256" fill="${sky}"/>
  <g transform="rotate(${-s.roll} 128 128)"><rect x="-200" y="${horizon}" width="656" height="600" fill="#2f6b3a"/></g>
  <circle cx="128" cy="128" r="118" fill="none" stroke="#000" stroke-width="20" opacity="0.6"/>
  <path d="M128 0 L128 18" stroke="#ccc" stroke-width="3"/>
  ${stamp}
</svg>`;
  }
  if (name === ENGINE_CAM) {
    // looking aft past the engine bell at the ground falling away
    const ground = Math.max(8, 220 - alt / 120);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <rect width="256" height="256" fill="#0a0a0a"/>
  <circle cx="128" cy="150" r="${ground}" fill="#2f6b3a"/>
  <circle cx="128" cy="150" r="${ground * 0.25}" fill="#555"/>
  ${flame ? `<circle cx="128" cy="150" r="${40 + s.throttle * 30}" fill="#ffcc55" opacity="0.75"/>` : ""}
  <path d="M60 256 L100 120 L156 120 L196 256 Z" fill="#444" stroke="#222"/>
  ${stamp}
</svg>`;
  }
  const horizon = 70 + s.pitch * 0.3;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
  <rect width="256" height="256" fill="${sky}"/>
  <g transform="rotate(${-s.roll} 128 128)">
    <ellipse cx="128" cy="${horizon + 400 + alt / 400}" rx="700" ry="420" fill="#2f6b3a"/>
  </g>
  ${flame ? `<path d="M118 200 L128 ${230 + s.throttle * 20} L138 200 Z" fill="#ffcc55" opacity="0.9"/>` : ""}
  <rect x="112" y="150" width="32" height="50" fill="#ddd" stroke="#333"/>
  <path d="M112 150 L128 120 L144 150 Z" fill="#bbb" stroke="#333"/>
  ${stamp}
</svg>`;
}

interface Client {
  ws: WebSocket;
  subs: Set<string>;
  runs: string[];
  rate: number;
  timer?: ReturnType<typeof setTimeout>;
}

const wss = new WebSocketServer({ server, path: "/datalink" });
wss.on("connection", (ws, req) => {
  const c: Client = { ws, subs: new Set(), runs: [], rate: 500 };
  console.log(`  ◆ client connected from ${req.socket.remoteAddress}`);
  ws.on("message", (data) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }
    const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === "string" ? [v] : []);
    for (const k of list(msg["+"])) c.subs.add(k);
    for (const k of list(msg["-"])) c.subs.delete(k);
    c.runs.push(...list(msg.run));
    if (typeof msg.rate === "number") c.rate = Math.max(50, msg.rate);
    for (const k of Object.keys(msg)) if (!["+", "-", "run", "rate", "binary"].includes(k)) console.log(`  ? ignored key ${k}`);
  });
  const loop = () => {
    if (ws.readyState !== WebSocket.OPEN) return;
    const out: Record<string, unknown> = {};
    const unknown: string[] = [];
    const runs = c.runs.splice(0);
    for (const api of runs) {
      const r = evaluate(api, true);
      if (r.unknown) unknown.push(api);
      else out[api] = jsonSafe(r.value);
    }
    for (const api of c.subs) {
      if (api in out) continue;
      const r = evaluate(api, false);
      if (r.unknown) unknown.push(api);
      else out[api] = jsonSafe(r.value);
    }
    if (unknown.length) out.unknown = unknown;
    ws.send(JSON.stringify(out));
    c.timer = setTimeout(loop, c.rate);
  };
  c.timer = setTimeout(loop, 50);
  ws.on("close", () => {
    clearTimeout(c.timer);
    console.log("  ◆ client disconnected");
  });
});

// ---------- kRPC (protobuf over WebSockets) on port 50001, sharing this simulation ----------
const KRPC_PORT = Number(process.env.KRPC_PORT ?? 50001);
const krpcWorld = createMockWorld({ read: (k, a = []) => read(k, a), act: (k, a = []) => act(k, a), state: s as Record<string, any> }); // eslint-disable-line @typescript-eslint/no-explicit-any
startKrpcMock(krpcWorld, KRPC_PORT).on("listening", () => console.log(`KRPC MOCK ▸ ws://localhost:${KRPC_PORT}  (4 craft: Ground Test Vehicle, Kerbal X-2, Relay Sat 1, Rover R-1)`));

// ---------- JRTI (Hullcam MJPEG streaming mod) on port 8080, rendering views from the same craft ----------
startJrtiMock(krpcWorld, Number(process.env.JRTI_PORT ?? 8080));

server.listen(PORT, () => {
  console.log(`TELEMACHUS MOCK ▸ ws://localhost:${PORT}/datalink`);
  console.log("  stage + throttle up from the UI to launch. Type 0-5 + Enter to set p.paused.");
});

process.stdin.on("data", (d) => {
  const n = Number(String(d).trim());
  if (Number.isInteger(n) && n >= 0 && n <= 5) {
    s.signal = n;
    console.log(`  ◆ p.paused = ${n}`);
  }
});
