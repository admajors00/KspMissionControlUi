import { useSend, useSignal } from "../../app/hooks";
import { CMD } from "../../core/api/keys";
import { GuardedSwitch } from "../../ui/components";

export function CriticalCommandsPanel() {
  const send = useSend();
  const { canCommand } = useSignal();
  return (
    <div className="row" style={{ justifyContent: "space-around" }}>
      <GuardedSwitch label="STAGE" onFire={() => send(CMD.stage)} disabled={!canCommand} />
      <GuardedSwitch label="ABORT" onFire={() => send(CMD.abort)} disabled={!canCommand} armMs={2000} />
      <GuardedSwitch label="QUICKSAVE" onFire={() => send(CMD.quickSave)} disabled={!canCommand} />
      <GuardedSwitch label="QUICKLOAD" onFire={() => send(CMD.quickLoad)} disabled={!canCommand} armMs={2000} />
      <GuardedSwitch label="REVERT LAUNCH" onFire={() => send(CMD.revertToLaunch)} disabled={!canCommand} armMs={2000} />
      <GuardedSwitch label="REVERT VAB" onFire={() => send(CMD.revertToEditor)} disabled={!canCommand} armMs={2000} />
    </div>
  );
}
