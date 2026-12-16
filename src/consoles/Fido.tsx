import { useCallback, useEffect, useState } from "react";
import { BODIES } from "../../shared/domain/bodies";
import { CMD, K } from "../api/keys";
import { TelemetryValue, action, asNumber } from "../api/protocol";
import type { TargetInfo } from "../links/types";
import { listTargets, send, setTarget, useMC, useSignal, useTelemetry } from "../state/store";
import { KV, PushButton, SevenSeg } from "../ui/components";
import { OrbitPlot } from "../ui/instruments";
import { fmtDeg, fmtDist, fmtDuration, fmtNum, fmtUT } from "../ui/format";

function useOrbit() {
  const v = useTelemetry([K.ApA, K.PeA, K.timeToAp, K.timeToPe, K.inclination, K.eccentricity, K.sma, K.period, K.argPe, K.lan, K.trueAnomaly, K.referenceBody]);
  const [ap, pe, tAp, tPe, inc, ecc, sma, period, argPe, lan, ta] = v.slice(0, 11).map((x) => asNumber(x));
  const body = typeof v[11] === "string" ? v[11] : undefined;
  return { ap, pe, tAp, tPe, inc, ecc, sma, period, argPe, lan, ta, body, b: body ? BODIES[body] : undefined };
}

export function OrbitalElementsPanel() {
  const { ap, pe, tAp, tPe, inc, ecc, sma, period, argPe, lan, ta, body, b } = useOrbit();
  const [apV, apU] = fmtDist(ap);
  const [peV, peU] = fmtDist(pe);
  return (
    <>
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
      {pe !== undefined && b?.atmo !== undefined && pe < b.atmo && <div className="screen amber">⚠ PERIAPSIS BELOW ATMOSPHERE ({fmtDist(b.atmo).join(" ")})</div>}
    </>
  );
}

export function OrbitPlotPanel() {
  const { sma, ecc, argPe, ta, body, b } = useOrbit();
  return (
    <div className="screen">
      <OrbitPlot sma={sma} ecc={ecc} argPe={argPe} trueAnomaly={ta} bodyRadius={b?.radius} atmosphere={b?.atmo} bodyName={body} />
    </div>
  );
}

export function TargetPanel() {
  const { canCommand } = useSignal();
  const v = useTelemetry([K.tarName, K.tarDistance, K.tarRelVel]);
  const tarName = typeof v[0] === "string" ? v[0] : undefined;
  const [targets, setTargets] = useState<TargetInfo[]>([]);
  const [busy, setBusy] = useState(false);
  // Reload the list when a link comes or goes (kRPC adds craft), and each time the list is opened.
  const gen = useMC((s) => s.gen);
  const link = useMC((s) => s.link);
  const krpcLink = useMC((s) => s.krpcLink);
  const refresh = useCallback(() => void listTargets().then(setTargets), []);
  useEffect(refresh, [refresh, gen, link, krpcLink]);
  const current = targets.find((t) => t.name === tarName);
  const vessels = targets.filter((t) => t.kind === "vessel");
  const bodies = targets.filter((t) => t.kind === "body");
  const pick = async (id: string) => {
    const t = targets.find((x) => x.id === id);
    if (!t) return;
    setBusy(true);
    await setTarget(t);
    setBusy(false);
  };
  return (
    <>
      <label className="field">
        SET TARGET
        <select value={current?.id ?? ""} disabled={!canCommand || busy || targets.length === 0} onFocus={refresh} onChange={(e) => void pick(e.target.value)}>
          <option value="">{targets.length === 0 ? "NO TARGETS (NO LINK)" : tarName && !current ? tarName.toUpperCase() : "— CHOOSE —"}</option>
          {vessels.length > 0 && (
            <optgroup label="VESSELS">
              {vessels.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name.toUpperCase()}
                  {t.detail ? ` (${t.detail.toUpperCase()})` : ""}
                </option>
              ))}
            </optgroup>
          )}
          {bodies.length > 0 && (
            <optgroup label={krpcLink === "open" ? "BODIES" : "BODIES (VESSELS NEED KRPC)"}>
              {bodies.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name.toUpperCase()}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      <div className="screen">
        <KV
          rows={[
            ["TGT", tarName?.toUpperCase() ?? "NONE"],
            ["RANGE", fmtDist(asNumber(v[1])).join(" ")],
            ["REL VEL", fmtNum(asNumber(v[2]), 1), "m/s"],
          ]}
        />
      </div>
      <PushButton label="CLEAR TARGET" onPress={() => send(CMD.clearTarget)} disabled={!canCommand || !tarName} />
    </>
  );
}

export function ManeuverPanel() {
  return <ManeuverPlanner />;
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
