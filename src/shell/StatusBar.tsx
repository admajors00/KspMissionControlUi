import { useStore } from "zustand";
import { useKeyboard, useLinkState, useServices, useSession } from "../app/hooks";
import { TELEMACHUS } from "../core/links/ids";
import type { ControlScheme } from "../core/services/KeyboardControl";

/** Ground station, the last thing in the log, and what the armed keyboard is doing. */
export function StatusBar() {
  const { log } = useServices();
  const link = useLinkState(TELEMACHUS);
  const hostPort = useSession((s) => s.hostPort);
  const rate = useSession((s) => s.rate);
  const last = useStore(log.store, (s) => s.entries.at(-1));
  const armed = useKeyboard((s) => s.armed);
  return (
    <footer className="statusbar">
      <span>
        GND {hostPort} · {link.toUpperCase()} · {rate}MS
      </span>
      <span className="ticker">
        {last ? `${last.dir === "up" ? "▲" : "◆"} ${last.text} ${last.status ? last.status.toUpperCase() : ""} ${last.detail ?? ""}` : "STANDING BY"}
      </span>
      <span className={armed ? "keys-armed" : ""}>
        {armed ? <KeysStatus /> : "ALT+1..9 STATIONS"}
      </span>
    </footer>
  );
}

/** "KEYS ARMED · DRIVE · CRUISE 8 · W · ESC SAFES": the scheme's own status, then the keys held. */
function KeysStatus() {
  const { keyboard } = useServices();
  const held = useKeyboard((s) => s.held);
  const scheme = useKeyboard((s) => s.scheme);
  const current = keyboard.current();
  return current ? <SchemeStatus key={scheme} scheme={current} held={held} /> : null;
}

function SchemeStatus({ scheme, held }: { scheme: ControlScheme; held: readonly string[] }) {
  useStore(scheme.store); // its status follows its state
  return <>{["KEYS ARMED", scheme.status(), held.join(" ").toUpperCase(), "ESC SAFES"].filter(Boolean).join(" · ")}</>;
}
