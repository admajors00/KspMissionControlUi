import { useNamedTelemetry, useSend, useSignal } from "../../app/hooks";
import { K, MECHJEB } from "../../core/api/keys";
import { asBool } from "../../core/api/protocol";
import { PushButton } from "../../ui/components";

export function MechJebPanel() {
  const send = useSend();
  const { canCommand } = useSignal();
  const { mods } = useNamedTelemetry({ mods: K.mods });
  const mj = typeof mods === "object" && mods && !Array.isArray(mods) && asBool(mods.mechjeb) === true;
  return mj ? (
    <div className="btn-grid" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
      {MECHJEB.map(([cmd, label]) => (
        <PushButton key={cmd} label={label} onPress={() => send(cmd)} disabled={!canCommand} face={cmd === "mj.smartassoff" ? "red" : undefined} />
      ))}
    </div>
  ) : (
    <div className="screen amber">MECHJEB NOT DETECTED (a.mods.mechjeb)</div>
  );
}
