import { useState } from "react";
import { BODIES } from "../api/bodies";
import { CMD, K } from "../api/keys";
import { TelemetryValue, action, asNumber } from "../api/protocol";
import { send, useSignal, useTelemetry } from "../state/store";
import { KV, Panel, PushButton, SevenSeg } from "../ui/components";
import { OrbitPlot } from "../ui/instruments";
import { fmtDeg, fmtDist, fmtDuration, fmtNum, fmtUT } from "../ui/format";
import { StationGrid } from "../ui/layout";

export function FidoConsole() {
  const v = useTelemetry([K.ApA, K.PeA, K.timeToAp, K.timeToPe, K.inclination, K.eccentricity, K.sma, K.period, K.argPe, K.lan, K.trueAnomaly, K.referenceBody, K.tarName, K.tarDistance, K.tarRelVel]);
  const [ap, pe, tAp, tPe, inc, ecc, sma, period, argPe, lan, ta] = v.slice(0, 11).map((x) => asNumber(x));
  const body = typeof v[11] === "string" ? v[11] : undefined;
  const tarName = typeof v[12] === "string" ? v[12] : undefined;
  const b = body ? BODIES[body] : undefined;
  const [apV, apU] = fmtDist(ap);
  const [peV, peU] = fmtDist(pe);
  return (
    <StationGrid station="fido">
      <Panel title="ORBITAL ELEMENTS" className="span-4">
        <div className="row">
          <SevenSeg label="APOAPSIS" value={apV} unit={apU} tone="green" />
          <SevenSeg label="PERIAPSIS" value={peV} unit={peU} tone={pe !== undefined && pe < (b?.atmo ?? 0) ? "red" : "green"} />
        </div>
        <div className="screen">
          <KV
            rows={[
              ["REF BODY", body?.toUpperCase() ?? "----"],
              ["T-AP", fmtDuration(tAp)],
              ["T-PE", fmtDuration(tPe)],
              ["INCLINATION", fmtDeg(inc, 3)],
              ["ECCENTRICITY", fmtNum(ecc, 5)],
              ["SEMI-MAJOR AX", fmtDist(sma).join(" ")],
              ["PERIOD", fmtDuration(period)],
              ["ARG PE", fmtDeg(argPe, 2)],
              ["LAN", fmtDeg(lan, 2)],
              ["TRUE ANOM", fmtDeg(ta, 2)],
            ]}
          />
        </div>
        {pe !== undefined && b?.atmo !== undefined && pe < b.atmo && (
          <div className="screen amber">⚠ PERIAPSIS BELOW ATMOSPHERE ({fmtDist(b.atmo).join(" ")})</div>
        )}
      </Panel>

      <Panel title="GROUND TRACK — ORBIT PLOT" className="span-5">
        <div className="screen">
          <OrbitPlot sma={sma} ecc={ecc} argPe={argPe} trueAnomaly={ta} bodyRadius={b?.radius} atmosphere={b?.atmo} bodyName={body} />
        </div>
      </Panel>

      <Panel title="TARGET" className="span-3">
        <div className="screen">
          <KV
            rows={[
              ["TGT", tarName?.toUpperCase() ?? "NONE"],
              ["RANGE", fmtDist(asNumber(v[13])).join(" ")],
              ["REL VEL", fmtNum(asNumber(v[14]), 1), "m/s"],
            ]}
          />
        </div>
        <PushButton label="CLEAR TARGET" onPress={() => send(CMD.clearTarget)} disabled={!useSignal().canCommand || !tarName} />
      </Panel>

      <Panel title="MANEUVER PLANNING" className="span-12">
        <ManeuverPlanner />
      </Panel>
    </StationGrid>
  );
}

function ManeuverPlanner() {
  const { canCommand } = useSignal();
  const [ut, nodes, tAp, tPe] = useTelemetry([K.ut, K.nodes, K.timeToAp, K.timeToPe]);
  const now = asNumber(ut);
  const [when, setWhen] = useState("ap");
  const [dt, setDt] = useState("60");
  const [pro, setPro] = useState("0");
  const [nrm, setNrm] = useState("0");
  const [rad, setRad] = useState("0");
  const list = Array.isArray(nodes) ? (nodes as Record<string, TelemetryValue>[]) : [];

  const targetUT = () => {
    if (now === undefined) return undefined;
    if (when === "ap") return now + (asNumber(tAp) ?? 0);
    if (when === "pe") return now + (asNumber(tPe) ?? 0);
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
