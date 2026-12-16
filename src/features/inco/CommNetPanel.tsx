import { useNamedTelemetry } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { asNumber } from "../../core/api/protocol";
import { KV, Lamp } from "../../ui/components";
import { fmtNum } from "../../ui/format";

export function CommNetPanel() {
  const { connected, signal, control, delay } = useNamedTelemetry({ connected: K.commConnected, signal: K.commSignal, control: K.commControl, delay: K.commDelay });
  return (
    <>
      <div className="annunciators">
        <Lamp label="CONNECTED" on={connected === true} color="green" />
        <Lamp label="NO CONTROL" on={control === "None" || control === "none"} color="red" />
      </div>
      <div className="screen">
        <KV
          rows={[
            ["SIGNAL STR", fmtNum((asNumber(signal) ?? NaN) * 100, 0), "%"],
            ["CONTROL", typeof control === "string" ? control.toUpperCase() : "----"],
            ["DELAY", fmtNum(asNumber(delay), 2), "s"],
          ]}
        />
      </div>
    </>
  );
}
