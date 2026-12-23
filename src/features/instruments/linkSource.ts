import { useEffect, useState } from "react";
import { useLinkState, useNamedTelemetry, useServices, useSession, useSignal, useTelemetryState } from "../../app/hooks";
import { defineSource } from "../../app/sources";
import { K } from "../../core/api/keys";
import { asBool, SIGNAL_TEXT } from "../../core/api/protocol";
import { TELEMACHUS } from "../../core/links/ids";

/** No telemetry for this long while linked counts as loss of signal. */
const STALE_MS = 3000;

/** The Telemachus link and the craft's signal, for lamps and screens: "@link.ok", "@link.signal"… */
export const linkSource = defineSource({
  id: "link",
  title: "LINK",
  fields: [
    { id: "ok", label: "LINK UP", format: "bool" },
    { id: "signalOk", label: "LINK UP AND CRAFT ANSWERING", format: "bool" },
    { id: "lost", label: "LOSS OF SIGNAL", format: "bool" },
    { id: "badSignal", label: "SIGNAL FAULT (NOT OK OR PAUSED)", format: "bool" },
    { id: "paused", label: "GAME PAUSED", format: "bool" },
    { id: "code", label: "SIGNAL CODE", format: "num0" },
    { id: "signal", label: "SIGNAL", format: "text" },
    { id: "carrier", label: "CARRIER", format: "text" },
    { id: "host", label: "GROUND STN", format: "raw" },
    { id: "rate", label: "DOWNLINK RATE", format: "num0", unit: "ms" },
    { id: "subscribed", label: "SUBSCRIBED", format: "num0", unit: "keys" },
  ],
  useValues: function useLinkValues() {
    const { code, linkOk } = useSignal();
    const link = useLinkState(TELEMACHUS);
    const host = useSession((s) => s.hostPort);
    const rate = useSession((s) => s.rate);
    const lastPushAt = useTelemetryState((s) => s.lastPushAt);
    const { paused } = useNamedTelemetry({ paused: K.isPaused });
    const { session } = useServices();
    const [now, setNow] = useState(Date.now());
    useEffect(() => {
      const t = setInterval(() => setNow(Date.now()), 500);
      return () => clearInterval(t);
    }, []);
    const stale = linkOk && now - lastPushAt > STALE_MS;
    return {
      ok: linkOk,
      signalOk: linkOk && code === 0,
      lost: !linkOk || stale,
      badSignal: code !== 0 && code !== 1,
      paused: linkOk && (code === 1 || asBool(paused) === true),
      code,
      signal: linkOk ? (SIGNAL_TEXT[code] ?? String(code)) : "NO CARRIER",
      carrier: link.toUpperCase(),
      host,
      rate,
      subscribed: session.subscribedKeys().length,
    };
  },
});
