import { useNamedTelemetry, useSend, useSignal } from "../../app/hooks";
import { CMD, K } from "../../core/api/keys";
import { asNumber, type TelemetryValue } from "../../core/api/protocol";
import { GuardedSwitch } from "../../ui/components";
import { fmtDuration, fmtNum } from "../../ui/format";

export function StagingPanel() {
  const send = useSend();
  const { canCommand } = useSignal();
  const { stages } = useNamedTelemetry({ stages: K.dvStages });
  return (
    <>
      <div className="row" style={{ justifyContent: "center" }}>
        <GuardedSwitch label="STAGE" onFire={() => send(CMD.stage)} disabled={!canCommand} />
      </div>
      <StageTable stages={stages} />
    </>
  );
}

function StageTable({ stages }: { stages: TelemetryValue | undefined }) {
  const rows = Array.isArray(stages) ? (stages as Record<string, TelemetryValue>[]) : [];
  if (!rows.length) return <div className="screen dim">ΔV DATA UNAVAILABLE</div>;
  const n = (o: Record<string, TelemetryValue>, ...ks: string[]) => {
    for (const k of ks) {
      const v = asNumber(o?.[k]);
      if (v !== undefined) return v;
    }
    return undefined;
  };
  return (
    <div className="screen" style={{ maxHeight: 220, overflow: "auto" }}>
      <table className="table">
        <thead>
          <tr>
            <th>STG</th>
            <th>ΔV</th>
            <th>TWR</th>
            <th>BURN</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s, i) => (
            <tr key={i}>
              <td>{n(s, "stage") ?? i}</td>
              <td>{fmtNum(n(s, "deltaVActual", "dvActual", "deltaV"), 0)}</td>
              <td>{fmtNum(n(s, "TWRActual", "twrActual", "twr"), 2)}</td>
              <td>{fmtDuration(n(s, "stageBurnTime", "burnTime"))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
