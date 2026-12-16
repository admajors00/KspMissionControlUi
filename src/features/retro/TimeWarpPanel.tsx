import { useLinkState, useNamedTelemetry, useNumbers, useRoleMayCommand, useSend } from "../../app/hooks";
import { CMD, K, WARP_RATES } from "../../core/api/keys";
import { action, asBool } from "../../core/api/protocol";
import { TELEMACHUS } from "../../core/links/ids";
import { PushButton, Rotary } from "../../ui/components";

export function TimeWarpPanel() {
  const send = useSend();
  const link = useLinkState(TELEMACHUS);
  const { index } = useNumbers({ index: K.warpIndex });
  const paused = asBool(useNamedTelemetry({ paused: K.isPaused }).paused) === true;
  // Time warp and pause work regardless of the antenna state (t.* handlers aren't gated by p.paused).
  const roleOk = useRoleMayCommand();
  const can = link === "open" && roleOk;
  return (
    <>
      <Rotary
        label="WARP SELECT"
        options={WARP_RATES.map((r, i) => ({ value: String(i), label: `${r >= 1000 ? r / 1000 + "K" : r}×` }))}
        value={index !== undefined ? String(index) : undefined}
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
