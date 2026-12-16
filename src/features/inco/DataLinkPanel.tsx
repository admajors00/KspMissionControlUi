import { useLinkState, useNamedTelemetry, useServices, useSession, useSignal } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { SIGNAL_TEXT } from "../../core/api/protocol";
import { TELEMACHUS } from "../../core/links/ids";
import { KV } from "../../ui/components";
import { fmtNum } from "../../ui/format";

export function DataLinkPanel() {
  const link = useLinkState(TELEMACHUS);
  const rate = useSession((s) => s.rate);
  const hostPort = useSession((s) => s.hostPort);
  const { code } = useSignal();
  const { version, phys } = useNamedTelemetry({ version: K.version, phys: K.physicsMode });
  const { session } = useServices();
  return (
    <>
      <div className="screen">
        <KV
          rows={[
            ["GROUND STN", hostPort],
            ["CARRIER", link.toUpperCase()],
            ["SIGNAL", SIGNAL_TEXT[code] ?? String(code)],
            ["TELEMACHUS", typeof version === "string" ? version : "----"],
            ["PHYSICS", typeof phys === "string" ? phys.toUpperCase() : "----"],
            ["SUBSCRIBED", String(session.subscribedKeys().length), "keys"],
          ]}
        />
      </div>
      <label className="field">
        DOWNLINK RATE: {rate} MS ({fmtNum(1000 / rate, 1)} HZ)
        <input type="range" min={100} max={2000} step={50} value={rate} onChange={(e) => session.setRate(Number(e.target.value))} />
      </label>
    </>
  );
}
