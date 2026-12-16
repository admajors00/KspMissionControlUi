import { useSend, useSignal } from "../../app/hooks";
import { CMD } from "../../core/api/keys";
import { GuardedSwitch } from "../../ui/components";

/** Stage and abort, behind switch guards. */
export function StageAbortPanel() {
  const send = useSend();
  const { canCommand } = useSignal();
  return (
    <>
      <div className="row" style={{ justifyContent: "space-around" }}>
        <GuardedSwitch label="STAGE" onFire={() => send(CMD.stage)} disabled={!canCommand} />
        <GuardedSwitch label="ABORT" onFire={() => send(CMD.abort)} disabled={!canCommand} armMs={2000} />
      </div>
      <p className="dim" style={{ margin: 0, fontSize: 12 }}>
        LIFT GUARD, THEN FLIP. ABORT REQUIRES A SECOND FLIP WITHIN 2 S.
      </p>
    </>
  );
}
