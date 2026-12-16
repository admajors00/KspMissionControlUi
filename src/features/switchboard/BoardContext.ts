import type { SwitchboardKind } from "../../../shared/ops/roles";
import type { PartCommand } from "../../../shared/parts/types";

export type RunPartCommand = (key: string, cmd: PartCommand) => Promise<void>;

/** What every switch on a board needs to know. */
export interface BoardContext {
  kind: SwitchboardKind;
  allowed: boolean;
  /** Key of the switch whose command is on its way. */
  busy: string | null;
  /** HARD hides each part's level. */
  hard: boolean;
  run: RunPartCommand;
  /** Who works this board, for the tooltips. */
  owners: string;
}
