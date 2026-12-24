import { useStore } from "zustand";
import { useLinkState, useNamedTelemetry, useNumbers, useRoleMayCommand, useService } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { TELEMACHUS } from "../../core/links/ids";
import { PushButton } from "../../ui/components";
import { fmtDuration } from "../../ui/format";
import { WARP_LEAD, nodesOf, warpIndexFor, warpTarget } from "./warpTo";
import { warpToNode } from "./WarpToNode";

/** WARP TO NODE: warps to just before the next maneuver node's burn; pressed again (or WARP STOP), it stops. */
export function WarpToNodeButton() {
  const warp = useService(warpToNode);
  const { warping, target: stopAt, ended } = useStore(warp.store);
  const { ut } = useNumbers({ ut: K.ut });
  const { nodes, stages } = useNamedTelemetry({ nodes: K.nodes, stages: K.dvStages });
  // like the rest of the warp controls: the link and the role, no antenna needed
  const link = useLinkState(TELEMACHUS);
  const roleOk = useRoleMayCommand();
  const may = link === "open" && roleOk;
  const target = ut === undefined ? undefined : warpTarget(nodes, stages, ut);
  // only while there's room for some warp before it
  const next = target && ut !== undefined && warpIndexFor(target.ut - ut) > 0 ? target : undefined;
  // inside the last stretch before a node there's nothing to warp to, but the node is still coming
  const soon = ut === undefined ? undefined : Math.min(...nodesOf(nodes).filter((n) => n.ut > ut).map((n) => n.ut - ut));

  const status = warping
    ? `STOPS IN ${stopAt !== undefined && ut !== undefined ? fmtDuration(stopAt - ut) : "…"} · PRESS AGAIN TO CANCEL`
    : next && ut !== undefined
      ? `STOPS ${fmtDuration(next.node - next.ut)} BEFORE THE NODE, IN ${fmtDuration(next.ut - ut)}`
      : soon !== undefined && soon < Infinity
        ? `NEXT NODE IN ${fmtDuration(soon)}`
        : "NO MANEUVER NODE AHEAD";
  return (
    <div className="row u-align-items-center">
      <PushButton
        label={warping ? "WARPING" : "WARP TO NODE"}
        lit={warping}
        tone="amber"
        disabled={!may || (!warping && !next)}
        onPress={() => (warping ? warp.cancel() : warp.start())}
        title={`Warp to ${WARP_LEAD} s before the burn starts (the node, less half the burn time)`}
      />
      <span className="dim">
        {status}
        {!warping && ended && ended !== "ARRIVED" ? ` · LAST: ${ended}` : ""}
      </span>
    </div>
  );
}
