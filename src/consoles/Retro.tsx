import { CMD, K, WARP_RATES } from "../api/keys";
import { action, asBool, asNumber } from "../api/protocol";
import { send, useMC, useTelemetry } from "../state/store";
import { PushButton, Rotary, SevenSeg } from "../ui/components";
import { useRoleGate } from "../state/permission";
import { fmtMET, fmtNum, fmtUT } from "../ui/format";

function useClocks() {
  const v = useTelemetry([K.ut, K.missionTime, K.warpRate, K.warpIndex, K.isPaused]);
  return { n: v.map((x) => asNumber(x)), paused: asBool(v[4]) === true };
}

export function MissionClocksPanel() {
  const { n } = useClocks();
  return (
    <>
      <SevenSeg label="MISSION ELAPSED TIME  DDD:HH:MM:SS" value={fmtMET(n[1])} />
      <SevenSeg label="UNIVERSAL TIME" value={fmtUT(n[0]).replace(/[YD]/g, "")} tone="green" />
      <div className="row">
        <SevenSeg label="WARP RATE" value={fmtNum(n[2], 0)} unit="×" />
      </div>
    </>
  );
}

export function TimeWarpPanel() {
  const link = useMC((s) => s.link);
  const { n, paused } = useClocks();
  // Time warp and pause work regardless of the antenna state (t.* handlers aren't gated by p.paused).
  const roleOk = useRoleGate((s) => s.command);
  const can = link === "open" && roleOk;
  return (
    <>
      <Rotary
        label="WARP SELECT"
        options={WARP_RATES.map((r, i) => ({ value: String(i), label: `${r >= 1000 ? r / 1000 + "K" : r}×` }))}
        value={n[3] !== undefined ? String(n[3]) : undefined}
        onSelect={(i) => send(action(CMD.timeWarp, i))}
        disabled={!can}
      />
      <div className="row">
        <PushButton label="WARP STOP" face="red" onPress={() => send(action(CMD.timeWarp, 0))} disabled={!can} />
        <PushButton label={paused ? "RESUME" : "PAUSE"} lit={paused} tone="amber" onPress={() => send(paused ? CMD.unpause : CMD.pause)} disabled={!can} />
        <PushButton label="MAP VIEW" onPress={() => send(CMD.mapToggle)} disabled={!can} />
      </div>
    </>
  );
}
