import type { CraftEntry } from "../../shared/ops/protocol";
/**
 * Fault engine ports. A scenario is a small object (one file per system under scenarios/) that the engine
 * starts, ticks once a second and stops; it only touches the game through GameActions, which the engine is
 * given (dependency inversion: tests pass a fake, play passes the kRPC adapter in krpcGame.ts).
 */
import type { ScenarioInfo } from "../../shared/ops/protocol";
import type { PartCommand, PartInfo } from "../../shared/parts/types";

export interface CraftTelemetry {
  met: number;
  /** kRPC situation name: preLaunch, flying, subOrbital, orbiting, escaping, landed, splashed, docked. */
  situation: string;
  altitude: number;
  body: string;
  /** Current thrust, N. */
  thrust: number;
  /** Electric charge, flow-enabled parts only. */
  ec: number;
  ecMax: number;
}

export interface GameActions {
  craftList(): Promise<CraftEntry[]>;
  parts(craftId: string): Promise<PartInfo[]>;
  apply(craftId: string, cmd: PartCommand): Promise<void>;
  telemetry(craftId: string): Promise<CraftTelemetry>;
}

export type ScenarioTick =
  /** The fault is doing harm. */
  | "active"
  /** The team has contained it (e.g. isolated the shorted bank); it may still clear. */
  | "isolated"
  /** Over: fixed, or it has run its course (the leaking tank is empty). */
  | "cleared";

export interface FaultContext {
  craftId: string;
  params: Record<string, number | string>;
  /** Scenario-private state that lives as long as the fault. */
  state: Record<string, unknown>;
  game: GameActions;
  /** This tick's parts of the target craft (read once per tick, shared by all faults on the craft). */
  parts(): Promise<PartInfo[]>;
  apply(cmd: PartCommand): Promise<void>;
  telemetry(): Promise<CraftTelemetry>;
  /** Mission log entry tied to this fault (secret by default: only SimSup sees it until the debrief). */
  log(text: string, secret?: boolean): void;
  /** Wall clock, ms. */
  now(): number;
}

export interface Scenario {
  info: ScenarioInfo;
  /** Parts a "part" parameter may point at, for SimSup's pick list and for random targets. */
  candidates(parts: PartInfo[], paramKey: string): PartInfo[];
  /** Describe the target for logs ("battery-B"). */
  target(ctx: FaultContext): Promise<string | undefined>;
  start(ctx: FaultContext): Promise<void>;
  tick(ctx: FaultContext): Promise<ScenarioTick>;
  /** Stop doing harm (cancel or clear). Leaves the part as it is: a dead bank stays off until the team acts. */
  stop(ctx: FaultContext): Promise<void>;
}
