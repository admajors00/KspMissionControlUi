import { useNamedTelemetry, useSend, useSignal } from "../../app/hooks";
import { CMD, K, SAS_MODES, SAS_SHORT } from "../../core/api/keys";
import { action } from "../../core/api/protocol";
import { Rotary } from "../../ui/components";
import { SystemToggle } from "../../widgets/SystemToggle";

export function SasPanel() {
  const send = useSend();
  const { canCommand } = useSignal();
  const { sasMode } = useNamedTelemetry({ sasMode: K.sasMode });
  const mode = typeof sasMode === "string" ? sasMode : undefined;
  return (
    <>
      <div className="row">
        <SystemToggle label="SAS" cmd={CMD.sas} stateKey={K.sasValue} />
        <SystemToggle label="RCS" cmd={CMD.rcs} stateKey={K.rcsValue} />
      </div>
      <Rotary
        label="SAS MODE SELECT"
        options={SAS_MODES.map((m) => ({ value: m, label: SAS_SHORT[m] }))}
        value={canCommand ? mode : undefined}
        disabled={!canCommand}
        onSelect={(m) => send(action(CMD.setSASMode, m))}
        sweep={300}
      />
      <div className="screen" style={{ textAlign: "center" }}>
        MODE: {canCommand ? (mode?.toUpperCase() ?? "----") : "----"}
      </div>
    </>
  );
}
