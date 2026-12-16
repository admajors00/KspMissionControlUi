import { useState } from "react";
import { useNamedTelemetry, useNumbers, useSend, useSignal } from "../../app/hooks";
import { CMD, K } from "../../core/api/keys";
import { action, asNumber, type TelemetryValue } from "../../core/api/protocol";
import { PushButton } from "../../ui/components";
import { fmtDist, fmtDuration, fmtNum, fmtUT } from "../../ui/format";

/** Create, list and delete maneuver nodes. */
export function ManeuverPanel() {
  const send = useSend();
  const { canCommand } = useSignal();
  const { nodes } = useNamedTelemetry({ nodes: K.nodes });
  const { now, tAp, tPe } = useNumbers({ now: K.ut, tAp: K.timeToAp, tPe: K.timeToPe });
  const [when, setWhen] = useState("ap");
  const [dt, setDt] = useState("60");
  const [pro, setPro] = useState("0");
  const [nrm, setNrm] = useState("0");
  const [rad, setRad] = useState("0");
  const list = Array.isArray(nodes) ? (nodes as Record<string, TelemetryValue>[]) : [];

  const targetUT = () => {
    if (now === undefined) return undefined;
    if (when === "ap") return now + (tAp ?? 0);
    if (when === "pe") return now + (tPe ?? 0);
    return now + Number(dt);
  };
  const add = () => {
    const t = targetUT();
    if (t === undefined) return;
    // KSP node delta-V vector is (radial, normal, prograde)
    return send(action(CMD.addNode, t.toFixed(2), Number(rad) || 0, Number(nrm) || 0, Number(pro) || 0));
  };

  return (
    <div className="row" style={{ alignItems: "flex-start" }}>
      <div className="panel-body" style={{ flex: "1 1 340px" }}>
        <div className="row">
          <label className="field">
            EXECUTE AT
            <select value={when} onChange={(e) => setWhen(e.target.value)}>
              <option value="ap">APOAPSIS</option>
              <option value="pe">PERIAPSIS</option>
              <option value="dt">T + SECONDS</option>
            </select>
          </label>
          {when === "dt" && (
            <label className="field">
              T + (S)
              <input inputMode="decimal" value={dt} onChange={(e) => setDt(e.target.value)} />
            </label>
          )}
        </div>
        <div className="row">
          <label className="field">
            PROGRADE m/s
            <input inputMode="decimal" value={pro} onChange={(e) => setPro(e.target.value)} />
          </label>
          <label className="field">
            NORMAL m/s
            <input inputMode="decimal" value={nrm} onChange={(e) => setNrm(e.target.value)} />
          </label>
          <label className="field">
            RADIAL m/s
            <input inputMode="decimal" value={rad} onChange={(e) => setRad(e.target.value)} />
          </label>
        </div>
        <PushButton label="UPLINK NODE" face="amber" onPress={add} disabled={!canCommand || now === undefined} />
      </div>
      <div className="screen" style={{ flex: "2 1 500px", minHeight: 150 }}>
        {list.length === 0 ? (
          <div className="dim">NO MANEUVER NODES</div>
        ) : (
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
              {list.map((n, i) => {
                const dv = Array.isArray(n.deltaV) ? (n.deltaV as number[]) : [];
                const mag = Math.hypot(...dv.map((x) => asNumber(x) ?? 0));
                const nut = asNumber(n.UT);
                return (
                  <tr key={i}>
                    <td>{i}</td>
                    <td>{fmtUT(nut)}</td>
                    <td>{fmtDuration(nut !== undefined && now !== undefined ? nut - now : undefined)}</td>
                    <td>{fmtNum(mag, 1)}</td>
                    <td>
                      {fmtDist(asNumber(n.ApA)).join("")} / {fmtDist(asNumber(n.PeA)).join("")}
                    </td>
                    <td>
                      <button className="pb red-face" style={{ minHeight: 0, padding: "2px 8px" }} disabled={!canCommand} onClick={() => send(action(CMD.removeNode, i))}>
                        DEL
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
