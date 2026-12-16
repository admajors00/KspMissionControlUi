import { useMemo, useState } from "react";
import { boardOwners, canWorkBoard, type SwitchboardKind } from "../../../shared/ops/roles";
import type { PartCommand } from "../../../shared/parts/types";
import { useDifficulty, useLinkState, useMyRole, useNamedTelemetry, useOps, useParts, usePartsPolling, useRoles, useServices } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { KRPC } from "../../core/links/ids";
import type { BoardContext } from "./BoardContext";
import { useBoardLayout } from "./boardLayout";
import { BOARD, isOnBoard } from "./boards";
import { BoardToolbar } from "./BoardToolbar";
import { buildFolders } from "./folders";
import { FolderSection } from "./FolderSection";
import { TotalsBar } from "./TotalsBar";
import { TransferForm } from "./TransferForm";

export interface SwitchboardConfig {
  kind: SwitchboardKind;
}

/**
 * Switchboard: the followed craft's parts for one system, with the switches a crew can actually work in KSP —
 * resource flow (isolating a bank or tank), crossfeed, transfers, panels, wheels, antennas, converters and
 * Kerbalism processes. Tools, not a repair button: faults are diagnosed and worked around with these.
 *
 * Difficulty HARD hides each part's level, so faults have to be found by isolation tests against the totals.
 */
export function SwitchboardPanel({ config: { kind } }: { config: SwitchboardConfig }) {
  usePartsPolling();
  const { resources, hint } = BOARD[kind];
  const parts = useParts((s) => s.parts);
  const error = useParts((s) => s.error);
  const krpc = useLinkState(KRPC);
  const { name } = useNamedTelemetry({ name: K.name });
  const hard = useDifficulty() === "hard";
  const { ctx, error: refused } = useBoardContext(kind, hard);
  const [layout, edit] = useBoardLayout(kind, typeof name === "string" ? name : "");
  const [renaming, setRenaming] = useState<string | null>(null);

  const shown = useMemo(() => parts.filter((p) => isOnBoard(kind, p)), [parts, kind]);
  const folders = useMemo(() => buildFolders(kind, shown, layout, resources, hard), [kind, shown, layout, resources, hard]);
  const present = resources.filter((r) => parts.some((p) => p.resources.some((x) => x.name === r && x.max > 0)));

  if (krpc !== "open") return <div className="screen amber">SWITCHBOARDS NEED THE KRPC LINK (LINK → ENABLE KRPC).</div>;
  if (error) return <div className="screen amber">{error}</div>;
  return (
    <>
      {present.length > 0 && <TotalsBar present={present} hard={hard} />}
      {shown.length === 0 ? (
        <div className="screen dim">
          NO {kind.toUpperCase()} PARTS ON THIS CRAFT{parts.length === 0 ? " (OR NO PARTS MODEL)" : ""}.
        </div>
      ) : (
        <>
          <BoardToolbar sort={layout.sort} folderIds={folders.map((f) => f.id)} hard={hard} edit={edit} onNewFolder={setRenaming} />
          <div className="sb-list">
            {folders.map((f) => (
              <FolderSection key={f.id} folder={f} folders={folders} layout={layout} edit={edit} present={present} ctx={ctx} renaming={renaming === f.id} setRenaming={setRenaming} />
            ))}
          </div>
        </>
      )}
      {present.length > 0 && <TransferForm parts={parts} resources={present} disabled={!ctx.allowed} run={ctx.run} />}
      {refused && <div className="screen amber">{refused}</div>}
      <p className="dim sb-hint">
        {hint} Folders and sorting are yours alone (saved in this browser).
        {!ctx.allowed && ` READ ONLY: ${ctx.owners} WORKS THIS BOARD.`}
      </p>
    </>
  );
}

/** Who may work the board, and sending its switches' commands one at a time with the last refusal. */
function useBoardContext(kind: SwitchboardKind, hard: boolean): { ctx: BoardContext; error: string | null } {
  const { parts } = useServices();
  const role = useMyRole();
  const roles = useRoles();
  const roster = useOps((s) => s.pub?.roster);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (key: string, cmd: PartCommand) => {
    setBusy(key);
    setError(null);
    setError(await parts.command(cmd, kind));
    setBusy(null);
  };
  const owners = boardOwners(roles, kind).join("/") || "ANY COMMANDING ROLE";
  return { ctx: { kind, allowed: canWorkBoard(roles, kind, role, roster), busy, hard, run, owners }, error };
}
