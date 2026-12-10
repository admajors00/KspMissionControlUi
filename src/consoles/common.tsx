import { useEffect, useRef, useState } from "react";
import { CMD, K } from "../api/keys";
import { SIGNAL_TEXT, action, asBool, asNumber } from "../api/protocol";
import { send, useMC, useSignal, useTelemetry } from "../state/store";
import { Lamp, PushButton } from "../ui/components";

/** Toggle that sends an explicit target state (opposite of live telemetry) to avoid latency double-toggles. */
export function SystemToggle(props: { label: string; cmd: string; stateKey: string; tone?: "green" | "amber" | "red" }) {
  const [raw] = useTelemetry([props.stateKey]);
  const { canCommand } = useSignal();
  const on = canCommand ? asBool(raw) ?? false : false;
  return (
    <PushButton
      label={props.label}
      lit={on}
      tone={props.tone}
      disabled={!canCommand}
      onPress={() => send(action(props.cmd, !on))}
      title={`${props.cmd}[${!on}]`}
    />
  );
}

export function ActionGroups() {
  return (
    <div className="btn-grid" style={{ gridTemplateColumns: "repeat(5, 1fr)" }}>
      {Array.from({ length: 10 }, (_, i) => (
        <SystemToggle key={i} label={`AG ${i + 1}`} cmd={CMD.ag(i + 1)} stateKey={CMD.agValue(i + 1)} tone="amber" />
      ))}
    </div>
  );
}

/** Caution & warning panel derived from live telemetry. */
export function CautionWarning() {
  const { code, linkOk } = useSignal();
  const vals = useTelemetry([K.sasValue, K.rcsValue, K.gearValue, K.brakeValue, K.lightValue, K.abortValue, K.geeForce, K.hottestPartRatio, K.commConnected, K.isPaused, K.warpRate]);
  const [sas, rcs, gear, brake, light, abort, g, heat, comm, tPaused, warp] = vals;
  const ok = linkOk && code === 0;
  const b = (v: unknown) => ok && asBool(v as never) === true;
  const gN = asNumber(g) ?? 0;
  const heatN = asNumber(heat) ?? 0;
  const lastPushAt = useMC((s) => s.lastPushAt);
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

/** Debounced throttle uplink (~10 Hz), always ending on the final value. */
export function useThrottleUplink() {
  const last = useRef(0);
  const pendingV = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (v: number) => {
    const fire = (x: number) => {
      last.current = Date.now();
      pendingV.current = null;
      void send(action(CMD.setThrottle, x.toFixed(3)));
    };
    const since = Date.now() - last.current;
    if (since >= 100) fire(v);
    else {
      pendingV.current = v;
      if (!timer.current)
        timer.current = setTimeout(() => {
          timer.current = null;
          if (pendingV.current !== null) fire(pendingV.current);
        }, 100 - since);
    }
  };
}
