// Curated Telemachus API keys used by the consoles. Names are exact strings from the plugin source.

export const K = {
  // status / meta
  paused: "p.paused",
  version: "a.version",
  mods: "a.mods",
  api: "a.api",
  physicsMode: "a.physicsMode",

  // vessel
  name: "v.name",
  body: "v.body",
  situation: "v.situationString",
  altitude: "v.altitude",
  radarAlt: "v.heightFromTerrain",
  lat: "v.lat",
  lon: "v.long",
  surfaceSpeed: "v.surfaceSpeed",
  verticalSpeed: "v.verticalSpeed",
  orbitalVelocity: "v.obtSpeed",
  /** Orbit-frame state vectors (KSP "zup": z = spin axis), for navball markers. */
  orbitPos: "o.pos",
  orbitVel: "o.vel",
  geeForce: "v.geeForce",
  mass: "v.mass",
  mach: "v.mach",
  dynPressure: "v.dynamicPressurekPa",
  staticPressure: "v.staticPressurekPa",
  atmoDensity: "v.atmosphericDensity",
  atmoTemp: "v.atmosphericTemperature",
  extTemp: "v.externalTemperature",
  ias: "v.indicatedAirSpeed",
  missionTime: "v.missionTime",
  currentStage: "v.currentStage",
  crewCount: "v.crewCount",
  crewCapacity: "v.crewCapacity",
  biome: "v.biome",

  // action-group state
  sasValue: "v.sasValue",
  rcsValue: "v.rcsValue",
  gearValue: "v.gearValue",
  brakeValue: "v.brakeValue",
  lightValue: "v.lightValue",
  abortValue: "v.abortValue",
  precisionValue: "v.precisionControlValue",

  // flight
  throttle: "f.throttle",
  /** Rover wheel inputs as applied (kRPC only). */
  wheelThrottle: "v.wheelThrottle",
  wheelSteer: "v.wheelSteer",
  sasMode: "f.sasMode",

  // orbit
  ApA: "o.ApA",
  PeA: "o.PeA",
  timeToAp: "o.timeToAp",
  timeToPe: "o.timeToPe",
  inclination: "o.inclination",
  eccentricity: "o.eccentricity",
  sma: "o.sma",
  period: "o.period",
  argPe: "o.argumentOfPeriapsis",
  lan: "o.lan",
  trueAnomaly: "o.trueAnomaly",
  referenceBody: "o.referenceBody",
  nodeCount: "o.maneuverNodes.count",
  nodes: "o.maneuverNodes",
  /** What is left of the next node's burn, m/s along north, east and up at the craft (kRPC only). */
  nodeBurn: "o.nextNodeBurn",

  // navball
  heading: "n.heading",
  pitch: "n.pitch",
  roll: "n.roll",

  // time
  ut: "t.universalTime",
  warpRate: "t.currentRate",
  warpIndex: "t.currentRateIndex",
  isPaused: "t.isPaused",

  // delta-v
  dvReady: "dv.ready",
  dvTotalVac: "dv.totalDVVac",
  dvTotalActual: "dv.totalDVActual",
  dvBurnTime: "dv.totalBurnTime",
  dvStageCount: "dv.stageCount",
  dvStages: "dv.stages",

  // resources
  resourceNames: "r.resourceNameList",

  // thermal / landing (WIP upstream)
  hottestPartTemp: "therm.hottestPartTemp",
  hottestPartMax: "therm.hottestPartMaxTemp",
  hottestPartRatio: "therm.hottestPartTempRatio",
  hottestPartName: "therm.hottestPartName",
  heatShieldTemp: "therm.heatShieldTempCelsius",
  timeToImpact: "land.timeToImpact",
  speedAtImpact: "land.speedAtImpact",
  suicideBurn: "land.suicideBurnCountdown",
  predictedLat: "land.predictedLat",
  predictedLon: "land.predictedLon",

  // comms
  commConnected: "comm.connected",
  commSignal: "comm.signalStrength",
  commControl: "comm.controlStateName",
  commDelay: "comm.signalDelay",

  // target
  tarName: "tar.name",
  tarDistance: "tar.distance",
  tarRelVel: "tar.o.relativeVelocity",
  tarType: "tar.type",
  /** From the craft to its target, metres north, east and up at the craft (kRPC only). */
  tarOffset: "tar.offset",
  /** The body the target goes round. */
  tarBody: "tar.o.orbitingBody",
  tarSma: "tar.o.sma",
  tarEcc: "tar.o.eccentricity",
  tarInc: "tar.o.inclination",
  tarLan: "tar.o.lan",
  tarArgPe: "tar.o.argumentOfPeriapsis",
  tarTrueAnomaly: "tar.o.trueAnomaly",
} as const;

export const resource = (name: string) => `r.resource[${name}]`;
export const resourceMax = (name: string) => `r.resourceMax[${name}]`;

/** Commands (all sent via the WebSocket `run` list). */
export const CMD = {
  stage: "f.stage",
  abort: "f.abort",
  setThrottle: "f.setThrottle",
  throttleZero: "f.throttleZero",
  throttleFull: "f.throttleFull",
  sas: "f.sas",
  rcs: "f.rcs",
  gear: "f.gear",
  brake: "f.brake",
  light: "f.light",
  precision: "f.precisionControl",
  ag: (n: number) => `f.ag${n}`,
  agValue: (n: number) => `v.ag${n}Value`,
  setSASMode: "f.setSASMode",
  timeWarp: "t.timeWarp",
  pause: "t.pause",
  unpause: "t.unpause",
  quickSave: "t.quickSave",
  quickLoad: "t.quickLoad",
  revertToLaunch: "t.revertToLaunch",
  revertToEditor: "t.revertToEditor",
  mapToggle: "m.toggleMapView",
  setFbW: "v.setFbW",
  setAttitude: "v.setAttitude",
  /** pitch, yaw, roll (-1..1) and X, Y, Z translation (sign only) in one fly-by-wire update. */
  setPYRXYZ: "v.setPitchYawRollXYZ",
  setTranslation: "v.setTranslation",
  /**
   * Rover wheels: throttle (+1 forward, -1 back) and steering (+1 left, -1 right), as KSP's wheelThrottle and
   * wheelSteer. Telemachus's fly-by-wire can't set these (it only sets pitch/yaw/roll/XYZ), so these are
   * Mission Control's own keys, answered by kRPC.
   */
  setWheelThrottle: "v.setWheelThrottle",
  setWheelSteer: "v.setWheelSteer",
  /** Both in one update: [throttle, steer]. */
  setWheel: "v.setWheelThrottleSteer",
  addNode: "o.addManeuverNode",
  removeNode: "o.removeManeuverNode",
  /** [index, UT, radial, normal, prograde] */
  updateNode: "o.updateManeuverNode",
  clearTarget: "tar.clearTarget",
} as const;

export const SAS_MODES = [
  "StabilityAssist",
  "Prograde",
  "Retrograde",
  "Normal",
  "Antinormal",
  "RadialIn",
  "RadialOut",
  "Target",
  "AntiTarget",
  "Maneuver",
] as const;

export const SAS_SHORT: Record<string, string> = {
  StabilityAssist: "STAB",
  Prograde: "PRO",
  Retrograde: "RETRO",
  Normal: "NML+",
  Antinormal: "NML−",
  RadialIn: "RAD IN",
  RadialOut: "RAD OUT",
  Target: "TGT+",
  AntiTarget: "TGT−",
  Maneuver: "MNVR",
};

export const MECHJEB = [
  ["mj.smartassoff", "OFF"],
  ["mj.node", "NODE"],
  ["mj.prograde", "PRO"],
  ["mj.retrograde", "RETRO"],
  ["mj.normalplus", "NML+"],
  ["mj.normalminus", "NML−"],
  ["mj.radialplus", "RAD+"],
  ["mj.radialminus", "RAD−"],
  ["mj.targetplus", "TGT+"],
  ["mj.targetminus", "TGT−"],
] as const;

/** KSP stock warp rates, by index (t.timeWarp[index]). */
export const WARP_RATES = [1, 5, 10, 50, 100, 1000, 10000, 100000];

/** Commands that need the guarded two-step switch. */
export const DANGEROUS = new Set<string>([
  CMD.abort,
  CMD.stage,
  CMD.quickLoad,
  CMD.quickSave,
  CMD.revertToLaunch,
  CMD.revertToEditor,
]);
