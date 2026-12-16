import { useEffect, useState } from "react";
import { useNamedTelemetry, useSignal, useTelemetryState } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { asBool, asNumber, SIGNAL_TEXT, type TelemetryValue } from "../../core/api/protocol";
import { Lamp } from "../../ui/components";

/** Caution & warning panel derived from live telemetry. */
export function CautionPanel() {
  const { code, linkOk } = useSignal();
  const { sas, rcs, gear, brake, light, abort, g, heat, comm, tPaused, warp } = useNamedTelemetry({
    sas: K.sasValue,
    rcs: K.rcsValue,
    gear: K.gearValue,
    brake: K.brakeValue,
    light: K.lightValue,
    abort: K.abortValue,
    g: K.geeForce,
    heat: K.hottestPartRatio,
    comm: K.commConnected,
    tPaused: K.isPaused,
    warp: K.warpRate,
  });
  const ok = linkOk && code === 0;
  const b = (v: TelemetryValue | undefined) => ok && asBool(v) === true;
  const gN = asNumber(g) ?? 0;
  const heatN = asNumber(heat) ?? 0;
  const lastPushAt = useTelemetryState((s) => s.lastPushAt);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  const stale = linkOk && now - lastPushAt > 3000;
  const masterCond = !linkOk || stale || (code !== 0 && code !== 1) || b(abort) || gN > 8 || heatN > 0.8;
  const [ackAt, setAckAt] = useState(0);
  const masterOn = masterCond && now - ackAt > 15000;
  return (
    <div className="panel-body">
      <button className={`master-alarm ${masterOn ? "on" : ""}`} onClick={() => setAckAt(Date.now())} aria-label="Master alarm — press to acknowledge">
        MASTER ALARM
      </button>
      <div className="annunciators">
        <Lamp label="LINK" on={linkOk} color="green" />
        <Lamp label="LOS" on={!linkOk || stale} color="red" blink />
        <Lamp label="NO PWR" on={linkOk && code === 2} color="red" />
        <Lamp label="ANT OFF" on={linkOk && code === 3} color="amber" />
        <Lamp label="NO ANT" on={linkOk && code === 4} color="red" />
        <Lamp label="NOT IN FLT" on={linkOk && code === 5} color="amber" />
        <Lamp label="PAUSE" on={linkOk && (code === 1 || asBool(tPaused) === true)} color="white" />
        <Lamp label="WARP" on={linkOk && (asNumber(warp) ?? 1) > 1} color="amber" />
        <Lamp label="SAS" on={b(sas)} color="green" />
        <Lamp label="RCS" on={b(rcs)} color="green" />
        <Lamp label="GEAR" on={b(gear)} color="green" />
        <Lamp label="BRAKE" on={b(brake)} color="amber" />
        <Lamp label="LIGHTS" on={b(light)} color="white" />
        <Lamp label="ABORT" on={b(abort)} color="red" blink />
        <Lamp label="HIGH G" on={ok && gN > 6} color={gN > 8 ? "red" : "amber"} />
        <Lamp label="OVERHEAT" on={ok && heatN > 0.6} color={heatN > 0.8 ? "red" : "amber"} blink={heatN > 0.8} />
        <Lamp label="COMM" on={linkOk && asBool(comm) !== false} color="green" title="comm.connected (CommNet)" />
      </div>
      <div className="dim" style={{ fontFamily: "var(--mono)", fontSize: 16 }}>
        SIG: <span className={code === 0 ? "" : "warn"}>{linkOk ? SIGNAL_TEXT[code] ?? code : "NO CARRIER"}</span>
      </div>
    </div>
  );
}
