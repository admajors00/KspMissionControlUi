import type { ReactNode } from "react";
import type { PanelItem } from "../../shared/config/model";
import { BOARDS, type SwitchboardKind } from "../../shared/ops/roles";
import { ApiCatalogPanel, CommNetPanel, DataLinkPanel, ModsPanel } from "../consoles/Inco";
import { CommandLogPanel, CriticalCommandsPanel, VehicleSystemsPanel } from "../consoles/Capcom";
import { CautionWarning } from "../consoles/common";
import { ConsumablesPanel, PropulsionStatusPanel, StagingPanel, ThrottlePanel } from "../consoles/Booster";
import { DriveControlPanel, RoverAttitudePanel, TrackPanel } from "../consoles/Rover";
import { ElectricalCrewPanel, ThermalPanel } from "../consoles/Eecom";
import { LifeSupportPanel } from "../consoles/Surgeon";
import { LogPanel, OpsGate, PollPanel, ReportPanel, RosterPanel, RulesPanel } from "../consoles/Mission";
import { ManeuverPanel, OrbitPlotPanel, OrbitalElementsPanel, TargetPanel } from "../consoles/Fido";
import { ManualControlPanel, MechJebPanel, NavballPanel, SasPanel } from "../consoles/Guido";
import { MissionClocksPanel, TimeWarpPanel } from "../consoles/Retro";
import { ArmPanel, DebriefPanel, EnginePanel, FaultsPanel, SimSupGate } from "../consoles/SimSup";
import { StageAbortPanel } from "../consoles/Flight";
import type { FieldSpec } from "../state/layout";
import { CameraFeed } from "../ui/camera";
import { DataFields } from "../ui/datapanel";
import { BOARD, Switchboard } from "../ui/switchboard";
import { NotePanel, NoteSettings } from "./note";
import { SwitchesPanel, SwitchesSettings } from "./switches";

/**
 * Every panel that can go on any tab. A panel type draws only the panel's contents; the layout grid draws the
 * frame, title plate and edit tools around it. Adding a panel = one entry here (open for extension).
 */

export const CATEGORIES = ["GENERAL", "FLIGHT", "PROPULSION", "GUIDANCE", "TRAJECTORY", "SYSTEMS", "COMMS", "SURFACE", "MISSION OPS", "SIMSUP"] as const;
export type Category = (typeof CATEGORIES)[number];

export interface SettingsProps {
  item: PanelItem;
  /** Merge into the item's config. */
  setConfig: (patch: Record<string, unknown>) => void;
}

export interface PanelTypeDef {
  type: string;
  title: string;
  category: Category;
  description: string;
  /** Default width in columns. */
  span: number;
  hazard?: boolean;
  /** Settings for a new panel of this type. */
  defaultConfig?: () => Record<string, unknown>;
  /** The panel's contents. */
  render: (item: PanelItem) => ReactNode;
  /** Type-specific settings shown in the panel's settings dialog. */
  Settings?: (p: SettingsProps) => ReactNode;
  /** The title for an item, when it depends on its config (switchboards). */
  titleOf?: (item: PanelItem) => string;
}

const fieldsOf = (item: PanelItem): FieldSpec[] => (Array.isArray(item.config?.fields) ? (item.config!.fields as FieldSpec[]) : []);
const boardOf = (item: PanelItem): SwitchboardKind => (BOARDS.includes(item.config?.kind as SwitchboardKind) ? (item.config!.kind as SwitchboardKind) : "power");

const T: PanelTypeDef[] = [
  // ---- general building blocks
  {
    type: "data",
    title: "DATA",
    category: "GENERAL",
    description: "Telemetry readouts you choose: big and seven-segment numbers, list rows, gauges and strip charts.",
    span: 4,
    defaultConfig: () => ({ fields: [{ key: "v.altitude", label: "ALTITUDE", view: "seg", format: "dist" }] }),
    render: (item) => <DataFields fields={fieldsOf(item)} />,
  },
  {
    type: "chart",
    title: "STRIP CHART",
    category: "GENERAL",
    description: "A data panel that starts with a strip chart.",
    span: 4,
    defaultConfig: () => ({ fields: [{ key: "v.altitude", label: "ALT", view: "chart", format: "kilo" }] }),
    render: (item) => <DataFields fields={fieldsOf(item)} />,
  },
  { type: "camera", title: "CAMERA", category: "GENERAL", description: "A camera feed (Telemachus, Hullcam or JRTI) with its own camera choice.", span: 4, render: (item) => <CameraFeed id={typeof item.config?.feed === "string" ? item.config.feed : `item-${item.id}`} /> },
  {
    type: "switches",
    title: "COMMAND SWITCHES",
    category: "GENERAL",
    description: "Your own switches and buttons, each connected to a game command or to one part's action, with status lamps and role permissions.",
    span: 4,
    hazard: true,
    defaultConfig: () => ({ switches: [] }),
    render: (item) => <SwitchesPanel item={item} />,
    Settings: SwitchesSettings,
  },
  { type: "note", title: "NOTE", category: "GENERAL", description: "Text: a checklist, procedure, label or reminder.", span: 3, defaultConfig: () => ({ text: "" }), render: (item) => <NotePanel item={item} />, Settings: NoteSettings },

  // ---- flight
  { type: "caution", title: "CAUTION & WARNING", category: "FLIGHT", description: "Master caution and warning lamps.", span: 4, hazard: true, render: () => <CautionWarning /> },
  { type: "stage-abort", title: "STAGE / ABORT", category: "FLIGHT", description: "Guarded STAGE and ABORT switches.", span: 4, hazard: true, render: () => <StageAbortPanel /> },
  { type: "critical-commands", title: "CRITICAL COMMANDS", category: "FLIGHT", description: "Guarded stage, abort, quicksave/load and revert.", span: 8, hazard: true, render: () => <CriticalCommandsPanel /> },
  { type: "vehicle-systems", title: "VEHICLE SYSTEMS", category: "FLIGHT", description: "SAS, RCS, gear, brakes, lights, precision and action groups.", span: 5, render: () => <VehicleSystemsPanel /> },
  { type: "command-log", title: "UPLINK / DOWNLINK LOG", category: "FLIGHT", description: "Every command sent and its answer, plus a raw command line.", span: 7, render: () => <CommandLogPanel /> },

  // ---- propulsion
  { type: "throttle", title: "THROTTLE", category: "PROPULSION", description: "Throttle lever with full and cut.", span: 3, hazard: true, render: () => <ThrottlePanel /> },
  { type: "propulsion-status", title: "PROPULSION STATUS", category: "PROPULSION", description: "ΔV, mass, stage, burn time and throttle chart.", span: 5, render: () => <PropulsionStatusPanel /> },
  { type: "staging", title: "STAGING", category: "PROPULSION", description: "Stage switch and the per-stage ΔV table.", span: 4, hazard: true, render: () => <StagingPanel /> },
  { type: "consumables", title: "CONSUMABLES", category: "PROPULSION", description: "Gauges for fuel, oxidizer, monoprop, EC and more.", span: 12, render: () => <ConsumablesPanel /> },

  // ---- guidance
  { type: "navball", title: "FLIGHT DIRECTOR / ATTITUDE INDICATOR", category: "GUIDANCE", description: "KSP-style navball (gimbal) with prograde, normal and radial markers.", span: 5, render: () => <NavballPanel /> },
  { type: "sas", title: "STABILITY AUGMENTATION", category: "GUIDANCE", description: "SAS and RCS toggles with the SAS mode selector.", span: 4, render: () => <SasPanel /> },
  { type: "mechjeb", title: "MECHJEB SMART A.S.S.", category: "GUIDANCE", description: "MechJeb attitude commands (needs MechJeb).", span: 3, render: () => <MechJebPanel /> },
  { type: "manual-control", title: "MANUAL CONTROL — KEYBOARD / FLY-BY-WIRE", category: "GUIDANCE", description: "Keyboard flying (WASD QE, IJKL HN) and fly-by-wire sliders.", span: 12, hazard: true, render: () => <ManualControlPanel /> },

  // ---- trajectory
  { type: "orbital-elements", title: "ORBITAL ELEMENTS", category: "TRAJECTORY", description: "Apoapsis, periapsis and the full orbital elements.", span: 4, render: () => <OrbitalElementsPanel /> },
  { type: "orbit-plot", title: "GROUND TRACK — ORBIT PLOT", category: "TRAJECTORY", description: "The orbit drawn around its body (the map).", span: 5, render: () => <OrbitPlotPanel /> },
  { type: "target", title: "TARGET", category: "TRAJECTORY", description: "Target name, range and relative speed.", span: 3, render: () => <TargetPanel /> },
  { type: "maneuver", title: "MANEUVER PLANNING", category: "TRAJECTORY", description: "Create, list and delete maneuver nodes.", span: 12, render: () => <ManeuverPanel /> },
  { type: "mission-clocks", title: "MISSION CLOCKS", category: "TRAJECTORY", description: "MET, universal time and warp rate.", span: 4, render: () => <MissionClocksPanel /> },
  { type: "time-warp", title: "TIME WARP CONTROL", category: "TRAJECTORY", description: "Warp selector, warp stop, pause and map view.", span: 4, hazard: true, render: () => <TimeWarpPanel /> },

  // ---- systems
  { type: "thermal", title: "THERMAL", category: "SYSTEMS", description: "Hottest part, heat limit and heat shield.", span: 4, hazard: true, render: () => <ThermalPanel /> },
  { type: "electrical-crew", title: "ELECTRICAL / CREW", category: "SYSTEMS", description: "Electric charge gauge and chart, crew count.", span: 4, render: () => <ElectricalCrewPanel /> },
  { type: "life-support", title: "LIFE SUPPORT", category: "SYSTEMS", description: "Kerbalism supplies with time remaining (kRPC).", span: 12, hazard: true, render: () => <LifeSupportPanel /> },
  {
    type: "switchboard",
    title: "SWITCHBOARD",
    category: "SYSTEMS",
    description: "Per-part switches for power, propellant, comms or life support (kRPC), with folders.",
    span: 12,
    defaultConfig: () => ({ kind: "power" }),
    titleOf: (item) => BOARD[boardOf(item)].title,
    render: (item) => <Switchboard kind={boardOf(item)} />,
    Settings: ({ item, setConfig }) => (
      <label className="field">
        BOARD
        <select value={boardOf(item)} onChange={(e) => setConfig({ kind: e.target.value })}>
          {BOARDS.map((b) => (
            <option key={b} value={b}>
              {BOARD[b].title}
            </option>
          ))}
        </select>
      </label>
    ),
  },

  // ---- comms
  { type: "data-link", title: "DATA LINK", category: "COMMS", description: "Telemachus link state and downlink rate.", span: 4, render: () => <DataLinkPanel /> },
  { type: "commnet", title: "COMMNET", category: "COMMS", description: "CommNet connection, signal and delay.", span: 4, render: () => <CommNetPanel /> },
  { type: "mods", title: "INSTALLED MODS (a.mods)", category: "COMMS", description: "Detected mods, unknown keys and errors.", span: 4, render: () => <ModsPanel /> },
  { type: "api-catalog", title: "API CATALOG — LIVE PROBE", category: "COMMS", description: "Browse every Telemachus key and watch any live.", span: 12, render: () => <ApiCatalogPanel /> },

  // ---- surface
  { type: "rover-attitude", title: "ATTITUDE — SLOPE / TILT", category: "SURFACE", description: "Car-style attitude indicator with slope and tilt.", span: 4, render: () => <RoverAttitudePanel /> },
  { type: "drive-control", title: "DRIVE CONTROL — WHEELS", category: "SURFACE", description: "Drive rovers like a car (kRPC): keys, cruise, limits.", span: 8, hazard: true, render: () => <DriveControlPanel /> },
  { type: "track", title: "TRACK", category: "SURFACE", description: "Breadcrumb map of where the rover has driven.", span: 4, render: () => <TrackPanel /> },

  // ---- mission ops (need the ops hub)
  { type: "mission-roster", title: "FLIGHT CONTROL ROOM", category: "MISSION OPS", description: "Who's on which console, mission clock and start.", span: 5, render: () => <OpsGate><RosterPanel /></OpsGate> },
  { type: "polls", title: "GO / NO-GO", category: "MISSION OPS", description: "Call and answer Go/No-Go polls.", span: 7, hazard: true, render: () => <OpsGate><PollPanel /></OpsGate> },
  { type: "flight-rules", title: "FLIGHT RULES", category: "MISSION OPS", description: "The mission's flight rules.", span: 5, render: () => <OpsGate><RulesPanel /></OpsGate> },
  { type: "report", title: "REPORT AN ANOMALY", category: "MISSION OPS", description: "Log an anomaly to the mission log.", span: 7, render: () => <OpsGate><ReportPanel /></OpsGate> },
  { type: "mission-log", title: "MISSION LOG", category: "MISSION OPS", description: "The shared mission log (and the debrief).", span: 12, render: () => <OpsGate><LogPanel /></OpsGate> },

  // ---- simsup (need the SimSup permission)
  { type: "simsup-engine", title: "FAULT ENGINE", category: "SIMSUP", description: "Connect the fault engine, difficulty, cascade, debrief.", span: 4, hazard: true, render: () => <SimSupGate><EnginePanel /></SimSupGate> },
  { type: "simsup-arm", title: "ARM A FAULT", category: "SIMSUP", description: "Pick a craft, a fault, a part and a trigger.", span: 8, render: () => <SimSupGate><ArmPanel /></SimSupGate> },
  { type: "simsup-faults", title: "FAULTS", category: "SIMSUP", description: "Armed and active faults.", span: 12, render: () => <SimSupGate><FaultsPanel /></SimSupGate> },
  { type: "simsup-debrief", title: "FULL LOG (SIMSUP)", category: "SIMSUP", description: "Everything, including hidden fault events.", span: 12, render: () => <SimSupGate><DebriefPanel /></SimSupGate> },
];

export const PANEL_TYPES: ReadonlyMap<string, PanelTypeDef> = new Map(T.map((t) => [t.type, t]));

export function panelType(type: string): PanelTypeDef | undefined {
  return PANEL_TYPES.get(type);
}

/** The title shown on an item: its own, else its type's. */
export function titleOf(item: PanelItem): string {
  if (item.title) return item.title;
  const t = panelType(item.type);
  return t?.titleOf?.(item) ?? t?.title ?? item.type.toUpperCase();
}

export function hazardOf(item: PanelItem): boolean {
  return item.hazard ?? panelType(item.type)?.hazard ?? false;
}
