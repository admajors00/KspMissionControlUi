/**
 * Mission operations: the state every browser shares (roster, Go/No-Go polls, flight rules, mission log,
 * difficulty) and the messages to and from the ops hub in the dev server (`/__ops`, see server/ops/hub.ts).
 * Shared by the browser and the server.
 */
import type { PartInfo } from "../parts/types";

// Roles are data now (see ./roles): re-exported here so existing imports keep working.
export { BOARDS, OBSERVER, type Role, type RoleDef, type RolePerms, type SwitchboardKind } from "./roles";
import type { Role, RoleDef } from "./roles";

export type Difficulty = "easy" | "hard";
export type PollAnswer = "GO" | "NO-GO" | "STANDBY";

export interface Member {
  id: string;
  name: string;
  role: Role;
  joinedAt: number;
}

export interface Poll {
  id: string;
  question: string;
  openedBy: string;
  openedAt: number;
  /** By role. */
  answers: Partial<Record<Role, { answer: PollAnswer; by: string; at: number }>>;
  closedAt?: number;
}

export type EventKind = "fault" | "report" | "action" | "poll" | "system" | "rule";

export interface MissionEvent {
  id: number;
  /** Wall clock, ms. */
  at: number;
  /** Mission elapsed time of the craft involved, s, when known. */
  met?: number;
  kind: EventKind;
  role?: Role;
  name?: string;
  craft?: string;
  text: string;
  /** Links a fault's events together for the debrief. */
  faultId?: string;
  /** Only SimSup sees it until the debrief is published. */
  secret?: boolean;
}

export interface EngineStatus {
  state: "idle" | "connecting" | "ready" | "error";
  message?: string;
  address?: string;
}

export interface PublicState {
  roster: Member[];
  poll: Poll | null;
  pollHistory: Poll[];
  rules: string[];
  difficulty: Difficulty;
  /** Wall-clock ms the mission was started by FLIGHT (null: not started). */
  missionStart: number | null;
  debriefPublished: boolean;
  engine: EngineStatus;
  /** The live role table (names, descriptions, permissions). */
  roles: RoleDef[];
}

// ---------- faults (SimSup) ----------

export type TriggerSpec =
  | { kind: "now" }
  | { kind: "met"; met: number }
  | { kind: "random"; from: number; to: number }
  | { kind: "event"; event: EventTrigger };

export type EventTrigger =
  | { type: "orbit" }
  | { type: "firstBurnAfterOrbit" }
  | { type: "altitudeBelow"; meters: number }
  | { type: "altitudeAbove"; meters: number }
  | { type: "soi"; body: string }
  | { type: "landed" };

export interface ScenarioParam {
  key: string;
  label: string;
  /** "part" params pick a part of the target craft that passes the scenario's filter. */
  kind: "part" | "number" | "text";
  default?: number | string;
  min?: number;
  max?: number;
}

export interface ScenarioInfo {
  id: string;
  title: string;
  system: "power" | "propulsion" | "attitude" | "comms" | "thermal" | "life";
  /** Who should notice and fix it. */
  roles: Role[];
  summary: string;
  /** What the team will see. */
  symptoms: string;
  /** Ways out (for SimSup's notes and the debrief). */
  fixes: string;
  params: ScenarioParam[];
  /** Needs a mod (e.g. Kerbalism) or a part (a drain valve) to work. */
  requires?: string;
}

export interface ArmSpec {
  /** Scenario id, or "random" to let the engine pick one that fits the craft. */
  scenario: string;
  craftId: string;
  craftName: string;
  params: Record<string, number | string>;
  trigger: TriggerSpec;
}

export type FaultPhase = "armed" | "active" | "isolated" | "cleared" | "cancelled" | "failed";

export interface FaultView {
  id: string;
  scenario: string;
  title: string;
  craftName: string;
  target?: string;
  phase: FaultPhase;
  trigger: TriggerSpec;
  armedAt: number;
  /** When a random trigger will fire (MET s), shown to SimSup only. */
  firesAtMet?: number;
  startedAt?: number;
  startedMet?: number;
  /** First anomaly report from the team after the fault started. */
  firstReportAt?: number;
  /** First team action on the faulty system. */
  firstActionAt?: number;
  isolatedAt?: number;
  clearedAt?: number;
  note?: string;
}

/** A flyable craft. KSP keeps parts in memory only for loaded craft: the active one and any within ~2.5 km of it. */
export interface CraftEntry {
  id: string;
  name: string;
  active?: boolean;
  /** false: unloaded, so kRPC sees no parts and part faults can't target or run on it until it loads. */
  loaded?: boolean;
}

export interface SimSupState {
  scenarios: ScenarioInfo[];
  faults: FaultView[];
  craft: CraftEntry[];
  /** Brownout cascade: low charge also shuts down reaction wheels (KSP does this anyway at zero). */
  cascade: boolean;
}

// ---------- messages ----------

export type ClientMsg =
  | { t: "join"; name: string; role: Role }
  | { t: "role"; role: Role }
  | { t: "report"; text: string; craft?: string }
  | { t: "action"; text: string; craft?: string; part?: string; system?: string }
  | { t: "poll.open"; question: string }
  | { t: "poll.answer"; pollId: string; answer: PollAnswer }
  | { t: "poll.close" }
  | { t: "rules.set"; rules: string[] }
  | { t: "mission.start" }
  | { t: "mission.reset" }
  | { t: "difficulty"; value: Difficulty }
  | { t: "sim.connect"; address: string; port: number }
  | { t: "sim.arm"; spec: ArmSpec }
  | { t: "sim.cancel"; faultId: string }
  | { t: "sim.clear"; faultId: string }
  | { t: "sim.parts"; craftId: string }
  | { t: "sim.cascade"; on: boolean }
  | { t: "sim.publish"; on: boolean }
  /** Replace the role table. Accepted only from a browser on the game PC. */
  | { t: "roles.set"; roles: RoleDef[] };

export type ServerMsg =
  /** `local`: this browser runs on the game PC (it may edit roles and save the default layout). */
  | { t: "hello"; id: string; local: boolean }
  | { t: "state"; state: PublicState }
  | { t: "simsup"; state: SimSupState }
  /**
   * The mission log, sent apart from the state so a change doesn't resend it all. `reset`: these are the whole log
   * (on joining, after a reset, or when this browser may now see secret events); otherwise they follow what it has.
   * SimSup and, once the debrief is published, everyone get the secret ones too.
   */
  | { t: "events"; events: MissionEvent[]; reset: boolean }
  /** `candidates`: per scenario id, the part ids its "part" parameter may point at on this craft. */
  | { t: "sim.parts"; craftId: string; parts: PartInfo[]; candidates: Record<string, string[]> }
  | { t: "error"; text: string };

export const OPS_PATH = "/__ops";
