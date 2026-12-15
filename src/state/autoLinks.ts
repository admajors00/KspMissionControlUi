import { type AutoLink, autoEnable, probeWebSocket } from "../links/autoLinks";
import { krpcEndpoint } from "../links/hub";
import { jrtiSource, setJrtiSettings, useCameraStore } from "./cameras";
import { connect, useMC } from "./store";

/**
 * Wiring for links/autoLinks.ts: kRPC and JRTI turn themselves on when the game answers on them, until the operator
 * picks in the LINK dialog. Checked once at start, and again each time Telemachus connects (the game came up).
 */

function links(): AutoLink[] {
  const mc = useMC.getState();
  const cam = useCameraStore.getState();
  return [
    {
      auto: mc.krpc.auto,
      enabled: mc.krpc.enabled,
      working: mc.krpc.enabled && mc.krpcLink === "open",
      probe: () => probeWebSocket(krpcEndpoint(mc.hostPort, mc.krpc).url),
      setEnabled: (on) => connect(undefined, { ...useMC.getState().krpc, enabled: on }),
    },
    {
      auto: cam.jrti.auto,
      enabled: cam.jrti.enabled,
      working: cam.jrti.enabled && !!cam.bySource.jrti?.ok,
      probe: () =>
        jrtiSource(cam.jrti, mc.hostPort)
          .list(AbortSignal.timeout(3000))
          .then((r) => r.ok, () => false),
      setEnabled: (on) => setJrtiSettings({ ...useCameraStore.getState().jrti, enabled: on }),
    },
  ];
}

let running: Promise<void> | null = null;
const check = () => (running ??= autoEnable(links).finally(() => (running = null)));

/** Start the checks; returns the stop function. */
export function startAutoLinks(): () => void {
  void check();
  return useMC.subscribe((s, prev) => {
    if (s.link === "open" && prev.link !== "open") void check();
  });
}
