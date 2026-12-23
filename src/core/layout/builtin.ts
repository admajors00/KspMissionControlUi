import { K, resource, resourceMax } from "../api/keys";
import { DEFAULT_ROLES } from "../../../shared/ops/roles";
import type { FieldSpec } from "./fieldSpec";
import type { Item, TabDef, UiConfig } from "../../../shared/config/model";

/**
 * The factory layout: the twelve stations as shipped. config/default-ui.json starts as a copy of this and is what
 * browsers actually load (the game PC can overwrite it); this stays as "restore factory default".
 * Item ids match the old per-station layout keys (panel titles) so saved v1 layouts migrate onto them; ids are
 * unique across tabs, so a panel that appears on two tabs gets a "<tab>:" prefix on the second.
 */

const P = (id: string, type: string, span: number, extra: Partial<Item & { title: string; hazard: boolean; config: Record<string, unknown> }> = {}): Item =>
  ({ id, kind: "panel", type, span, ...extra }) as Item;
const data = (id: string, span: number, fields: FieldSpec[], hazard?: boolean): Item => P(id, "data", span, { title: id, config: { fields }, ...(hazard ? { hazard } : {}) });

export const BUILTIN_TABS: TabDef[] = [
  {
    id: "flight",
    name: "FLIGHT",
    sub: "OVERVIEW",
    items: [
      data("FLIGHT DYNAMICS SUMMARY", 8, [
        { key: K.altitude, label: "ALTITUDE ASL", view: "big", format: "dist" },
        { key: K.surfaceSpeed, label: "SURFACE VEL", view: "big", format: "num1", unit: "m/s" },
        { key: K.orbitalVelocity, label: "ORBITAL VEL", view: "big", format: "num1", unit: "m/s", tone: "green" },
        { key: K.ApA, label: "APOAPSIS", view: "seg", format: "dist" },
        { key: K.PeA, label: "PERIAPSIS", view: "seg", format: "dist", redBelow: 0 },
        { key: K.timeToAp, label: "T-APOAPSIS", view: "seg", format: "num0", unit: "s" },
        { key: K.verticalSpeed, label: "VERT SPEED", view: "seg", format: "num1", unit: "m/s", tone: "green", redBelow: -50 },
        { key: K.altitude, label: "ALT", view: "chart", format: "kilo" },
        { key: K.surfaceSpeed, label: "VEL SRF", view: "chart", format: "num0", color: "#ffb000" },
      ]),
      P("CAUTION & WARNING", "caution", 4),
      data("TRAJECTORY", 4, [
        { key: K.geeForce, label: "G LOAD", view: "row", format: "num2", unit: "g" },
        { key: K.mach, label: "MACH", view: "row", format: "num2", unit: "" },
        { key: K.dynPressure, label: "DYN Q", view: "row", format: "num2", unit: "kPa" },
        { key: K.radarAlt, label: "RADAR ALT", view: "row", format: "dist" },
        { key: K.timeToAp, label: "T-AP", view: "row", format: "duration" },
        { key: K.lat, key2: K.lon, label: "POSITION", view: "row", format: "latlon" },
        { key: K.currentStage, label: "STAGE", view: "row", format: "num0" },
        { key: K.geeForce, label: "G", view: "chart", format: "num1", color: "#ff6b60", height: 90 },
      ]),
      P("FIDO TV — CAMERA 1", "camera", 4, { title: "FIDO TV — CAMERA 1", config: { feed: "flight" } }),
      P("BOOSTER — STAGING", "stage-abort", 4, { title: "BOOSTER — STAGING" }),
    ],
  },
  {
    id: "capcom",
    name: "CAPCOM",
    sub: "COMMAND",
    items: [
      P("VEHICLE SYSTEMS", "vehicle-systems", 5),
      P("CAPCOM — UPLINK / DOWNLINK LOG", "command-log", 7, { title: "CAPCOM — UPLINK / DOWNLINK LOG" }),
      P("CRITICAL COMMANDS", "critical-commands", 8),
      P("capcom:CAUTION & WARNING", "caution", 4),
    ],
  },
  {
    id: "booster",
    name: "BOOSTER",
    sub: "PROPULSION",
    items: [
      P("THROTTLE", "throttle", 3),
      P("PROPULSION STATUS", "propulsion-status", 5),
      P("STAGING", "staging", 4),
      P("CONSUMABLES", "consumables", 12),
      P("PROPELLANT SWITCHBOARD", "switchboard", 12, { config: { kind: "propellant" } }),
    ],
  },
  {
    id: "guido",
    name: "GUIDO",
    sub: "GUIDANCE",
    items: [
      P("FLIGHT DIRECTOR / ATTITUDE INDICATOR", "navball", 5),
      P("STABILITY AUGMENTATION", "sas", 4),
      P("MECHJEB SMART A.S.S.", "mechjeb", 3),
      P("MANUAL CONTROL — KEYBOARD / FLY-BY-WIRE", "manual-control", 12),
    ],
  },
  {
    id: "fido",
    name: "FIDO",
    sub: "FLT DYNAMICS",
    items: [
      P("ORBITAL ELEMENTS", "orbital-elements", 4),
      P("GROUND TRACK — ORBIT PLOT", "orbit-plot", 5),
      P("TARGET", "target", 3),
      P("MANEUVER PLANNING", "maneuver", 5),
      P("MANEUVER NODES", "maneuver-nodes", 7),
    ],
  },
  {
    id: "eecom",
    name: "EECOM",
    sub: "ENVIRONMENT",
    items: [
      data("ATMOSPHERE", 4, [
        { key: K.staticPressure, label: "STATIC P", view: "seg", format: "num2", unit: "kPa", tone: "green" },
        { key: K.dynPressure, label: "DYN Q", view: "seg", format: "num2", unit: "kPa", redAbove: 40 },
        { key: K.atmoDensity, label: "DENSITY", view: "row", format: "num4", unit: "kg/m³" },
        { key: K.atmoTemp, label: "ATMO TEMP", view: "row", format: "num1", unit: "K" },
        { key: K.extTemp, label: "EXT TEMP", view: "row", format: "num1", unit: "K" },
        { key: K.mach, label: "MACH", view: "row", format: "num2" },
        { key: K.ias, label: "IAS", view: "row", format: "num1", unit: "m/s" },
        { key: K.biome, label: "BIOME", view: "row", format: "text" },
        { key: K.dynPressure, label: "Q kPa", view: "chart", format: "num1", color: "#ffb000", height: 100 },
      ]),
      P("THERMAL", "thermal", 4),
      P("ELECTRICAL / CREW", "electrical-crew", 4),
      P("POWER SWITCHBOARD", "switchboard", 12, { config: { kind: "power" } }),
    ],
  },
  {
    id: "retro",
    name: "RETRO",
    sub: "TIME / LANDING",
    items: [
      P("MISSION CLOCKS", "mission-clocks", 4),
      P("TIME WARP CONTROL", "time-warp", 4),
      data("RETRO — LANDING PREDICTION", 4, [
        { key: K.timeToImpact, label: "TIME TO IMPACT", view: "seg", format: "num1", unit: "s", redBelow: 15 },
        { key: K.speedAtImpact, label: "IMPACT SPEED", view: "seg", format: "num1", unit: "m/s" },
        { key: K.suicideBurn, label: "SUICIDE BURN IN", view: "seg", format: "num1", unit: "s", tone: "green", redBelow: 5, newRow: true },
        { key: K.situation, label: "SITUATION", view: "row", format: "text" },
        { key: K.radarAlt, label: "RADAR ALT", view: "row", format: "num0", unit: "m" },
        { key: K.verticalSpeed, label: "VERT SPD", view: "row", format: "num1", unit: "m/s" },
        { key: K.predictedLat, key2: K.predictedLon, label: "IMPACT AT", view: "row", format: "latlon" },
        { key: K.timeToImpact, label: "T-IMPACT", view: "row", format: "duration" },
      ]),
      P("GROUND TRACK", "ground-track", 12),
    ],
  },
  {
    id: "inco",
    name: "INCO",
    sub: "COMMS / API",
    items: [
      P("DATA LINK", "data-link", 4),
      P("COMMNET", "commnet", 4),
      P("INSTALLED MODS (a.mods)", "mods", 4),
      P("API CATALOG — LIVE PROBE", "api-catalog", 12),
      P("COMMS SWITCHBOARD", "switchboard", 6, { config: { kind: "comms" } }),
    ],
  },
  {
    id: "rover",
    name: "ROVER",
    sub: "SURFACE DRIVE",
    items: [
      P("ATTITUDE — SLOPE / TILT", "rover-attitude", 4),
      P("DRIVE CAMERA", "camera", 5, { title: "DRIVE CAMERA", config: { feed: "rover" } }),
      data("SURFACE NAV", 3, [
        { key: K.surfaceSpeed, label: "GROUND SPEED", view: "big", format: "num1", unit: "m/s" },
        { key: K.verticalSpeed, label: "CLIMB", view: "row", format: "num1", unit: "m/s" },
        { key: K.radarAlt, label: "RADAR ALT", view: "row", format: "dist" },
        { key: K.altitude, label: "ELEVATION", view: "row", format: "dist" },
        { key: K.lat, key2: K.lon, label: "POSITION", view: "row", format: "latlon" },
        { key: K.biome, label: "BIOME", view: "row", format: "text" },
        { key: K.situation, label: "SITUATION", view: "row", format: "text" },
        { key: resource("ElectricCharge"), label: "EC", view: "gauge", format: "num0", max: resourceMax("ElectricCharge") },
        { key: K.surfaceSpeed, label: "SPEED", view: "chart", format: "num1", color: "#ffb000", height: 70 },
      ]),
      P("DRIVE CONTROL — WHEELS", "drive-control", 8),
      P("TRACK", "track", 4),
    ],
  },
  {
    id: "surgeon",
    name: "SURGEON",
    sub: "LIFE SUPPORT",
    items: [P("LIFE SUPPORT", "life-support", 12), P("LIFE SUPPORT (KERBALISM)", "switchboard", 12, { config: { kind: "life" } })],
  },
  {
    id: "mission",
    name: "MISSION",
    sub: "ROOM / POLLS",
    items: [
      P("FLIGHT CONTROL ROOM", "mission-roster", 5),
      P("GO / NO-GO", "polls", 7),
      P("FLIGHT RULES", "flight-rules", 5),
      P("REPORT AN ANOMALY", "report", 7),
      P("MISSION LOG", "mission-log", 12),
    ],
  },
  {
    id: "simsup",
    name: "SIMSUP",
    sub: "FAULTS",
    roles: ["SIMSUP"],
    items: [P("FAULT ENGINE", "simsup-engine", 4), P("ARM A FAULT", "simsup-arm", 8), P("FAULTS", "simsup-faults", 12), P("FULL LOG (SIMSUP)", "simsup-debrief", 12)],
  },
];

export const BUILTIN_CONFIG: UiConfig = { version: 2, tabs: BUILTIN_TABS, roles: DEFAULT_ROLES };
