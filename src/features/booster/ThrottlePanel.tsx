import { useNumbers, useSend, useSignal } from "../../app/hooks";
import { CMD, K } from "../../core/api/keys";
import { PushButton, SevenSeg, ThrottleLever } from "../../ui/components";
import { fmtNum } from "../../ui/format";
import { useThrottleUplink } from "./useThrottleUplink";

export function ThrottlePanel() {
  const send = useSend();
  const { canCommand } = useSignal();
  const { thr } = useNumbers({ thr: K.throttle });
  const sendThrottle = useThrottleUplink();
  const throttle = canCommand ? thr : undefined;
  return (
    <>
      <div className="throttle">
        <ThrottleLever value={throttle} onChange={sendThrottle} disabled={!canCommand} />
        <div className="panel-body">
          <PushButton label="FULL" face="amber" onPress={() => send(CMD.throttleFull)} disabled={!canCommand} />
          <PushButton label="CUT" face="red" onPress={() => send(CMD.throttleZero)} disabled={!canCommand} />
          <SevenSeg label="CMD" value={fmtNum(throttle !== undefined ? throttle * 100 : undefined, 0)} unit="%" size="small" />
        </div>
      </div>
      <p className="dim" style={{ margin: 0, fontSize: 11 }}>
        DRAG LEVER OR FOCUS + ↑/↓ (SHIFT FINE), Z FULL, X CUT
      </p>
    </>
  );
}
