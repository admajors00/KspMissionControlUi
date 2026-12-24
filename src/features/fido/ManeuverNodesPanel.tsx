import { useStore } from "zustand";
import { useSend, useService, useSignal } from "../../app/hooks";
import { CMD } from "../../core/api/keys";
import { action } from "../../core/api/protocol";
import { fmtDist, fmtDuration, fmtNum, fmtUT } from "../../ui/format";
import { apsides, planLegs } from "./maneuver";
import { afterDelete, maneuverDraft } from "./maneuverDraft";
import { useFlightPlan } from "./useFlightPlan";

const btn = { minHeight: 0, padding: "2px 8px" };

/** The uplinked maneuver nodes: when, how much and what each makes of the orbit. EDIT loads one into MANEUVER PLANNING. */
export function ManeuverNodesPanel() {
  const send = useSend();
  const { canCommand } = useSignal();
  const { now, nodes, orbit, radius } = useFlightPlan();
  const drafts = useService(maneuverDraft);
  const editing = useStore(drafts.store, (d) => d.editing);
  const legs = orbit && now !== undefined ? planLegs(orbit, nodes, now) : [];

  const remove = async (index: number) => {
    if (await send(action(CMD.removeNode, index))) drafts.set(afterDelete(drafts.get(), index));
  };

  if (nodes.length === 0) return <div className="screen dim">NO MANEUVER NODES</div>;
  return (
    <div className="screen">
      <table className="table">
        <thead>
          <tr>
            <th>#</th>
            <th>EXEC UT</th>
            <th>T-</th>
            <th>ΔV</th>
            <th>RESULT AP / PE</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {nodes.map((n) => {
            const leg = legs.find((l) => l.ut === n.ut);
            const r = leg && radius !== undefined ? apsides(leg.after, radius) : undefined;
            return (
              <tr key={n.index} className={n.index === editing ? "warn" : undefined}>
                <td>{n.index}</td>
                <td>{fmtUT(n.ut)}</td>
                <td>{fmtDuration(now !== undefined ? n.ut - now : undefined)}</td>
                <td>{fmtNum(Math.hypot(...n.dv), 1)}</td>
                <td>{r ? `${r.ap === Infinity ? "ESC" : fmtDist(r.ap).join("")} / ${fmtDist(r.pe).join("")}` : "----"}</td>
                <td className="u-white-space-nowrap">
                  <button type="button" className="pb" style={btn} title="Load it into MANEUVER PLANNING to change it" onClick={() => drafts.edit(n.index, n)}>
                    {n.index === editing ? "EDITING" : "EDIT"}
                  </button>{" "}
                  <button type="button" className="pb red-face" style={btn} disabled={!canCommand} onClick={() => void remove(n.index)}>
                    DEL
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
