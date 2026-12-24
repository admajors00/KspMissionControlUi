import { useSend, useSignal } from "../../app/hooks";
import { MECHJEB } from "../../core/api/keys";
import { PushButton } from "../../ui/components";

/** MechJeb's Smart A.S.S. attitude modes. The module requires MechJeb, so the layout explains when it's missing. */
export function MechJebPanel() {
  const send = useSend();
  const { canCommand } = useSignal();
  return (
    <div className="btn-grid cols-2">
      {MECHJEB.map(([cmd, label]) => (
        <PushButton key={cmd} label={label} onPress={() => send(cmd)} disabled={!canCommand} face={cmd === "mj.smartassoff" ? "red" : undefined} />
      ))}
    </div>
  );
}
