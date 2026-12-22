import { useServices, useSession } from "../../app/hooks";
import { fmtNum } from "../../ui/format";

/** How often Telemachus sends telemetry: a setting of this browser, not a command to the craft. */
export function DownlinkRate() {
  const rate = useSession((s) => s.rate);
  const { session } = useServices();
  return (
    <label className="field">
      DOWNLINK RATE: {rate} MS ({fmtNum(1000 / rate, 1)} HZ)
      <input type="range" min={100} max={2000} step={50} value={rate} onChange={(e) => session.setRate(Number(e.target.value))} />
    </label>
  );
}
