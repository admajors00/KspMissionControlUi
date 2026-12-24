import type { FaultView } from "../../../shared/ops/protocol";
import { useOps, useServices } from "../../app/hooks";
import { PushButton } from "../../ui/components";

/** Stable empty list for store selectors (a new [] each time would re-render forever). */
const EMPTY: never[] = [];

export function FaultsPanel() {
  const faults = useOps((s) => s.sim?.faults ?? EMPTY);
  return (
    <>
      {faults.length === 0 ? (
        <div className="screen dim">NO FAULTS ARMED.</div>
      ) : (
        <div className="u-display-flex u-flex-direction-column u-gap-4px">
          {[...faults].reverse().map((f) => (
            <FaultRow key={f.id} f={f} />
          ))}
        </div>
      )}
    </>
  );
}

const ago = (a?: number, b?: number) => (a && b ? `+${Math.round((a - b) / 1000)}s` : "—");

function FaultRow({ f }: { f: FaultView }) {
  const { ops } = useServices();
  const live = f.phase === "armed" || f.phase === "active" || f.phase === "isolated";
  return (
    <div className="sim-fault">
      <div>
        <span className={`phase ${f.phase}`}>{f.phase.toUpperCase()}</span> {f.id} · <b>{f.title}</b> · {f.craftName}
        {f.target && <> · {f.target}</>}
        {f.firesAtMet !== undefined && f.phase === "armed" && <span className="dim"> · FIRES AT MET {Math.round(f.firesAtMet)}s</span>}
        {f.note && <div className="dim">{f.note}</div>}
      </div>
      <div className="row">
        {(f.phase === "active" || f.phase === "isolated") && <PushButton label="CLEAR (REPAIRED)" tone="green" onPress={() => ops.send({ t: "sim.clear", faultId: f.id })} />}
        {live && <PushButton label="CANCEL" onPress={() => ops.send({ t: "sim.cancel", faultId: f.id })} />}
      </div>
      <div className="sim-times">
        STARTED {f.startedAt ? new Date(f.startedAt).toLocaleTimeString() : "—"}
        {f.startedMet !== undefined && ` (MET ${Math.round(f.startedMet)}s)`} · FIRST REPORT {ago(f.firstReportAt, f.startedAt)} · FIRST ACTION {ago(f.firstActionAt, f.startedAt)} · ISOLATED{" "}
        {ago(f.isolatedAt, f.startedAt)} · CLEARED {ago(f.clearedAt, f.startedAt)}
      </div>
    </div>
  );
}
