import { useKeyboard, useLayout, useNamedTelemetry, useNumbers, useServices, useSession, useSignal } from "../app/hooks";
import { K } from "../core/api/keys";
import { SIGNAL_TEXT, type TelemetryValue } from "../core/api/protocol";
import { KRPC } from "../core/links/ids";
import { Lamp, PushButton, SevenSeg } from "../ui/components";
import { fmtMET, fmtUT } from "../ui/format";
import { RoleChip } from "./RoleChip";

export function TopBar(props: { onConn: () => void; onCraft: () => void; onRole: () => void; crt: boolean; setCrt: (b: boolean) => void }) {
  const { keyboard, layout } = useServices();
  const { met, ut } = useNumbers({ met: K.missionTime, ut: K.ut });
  const { canCommand } = useSignal();
  const editing = useLayout((s) => s.editing);
  const keysArmed = useKeyboard((s) => s.armed);
  // the last scheme used is the one KEYS arms; driving can't run without kRPC
  const scheme = useKeyboard((s) => s.scheme);
  const blocked = useSession(() => keyboard.scheme(scheme)?.unavailable?.());
  return (
    <header className="topbar">
      <Brand />
      <div className="top-clocks">
        <SevenSeg label="MET" value={fmtMET(met)} tone="green" />
        <SevenSeg label="UT" value={fmtUT(ut).replace(/[YD]/g, "")} size="small" />
        <CraftBox onOpen={props.onCraft} />
      </div>
      <div className="top-right">
        <RoleChip onOpen={props.onRole} />
        <LinkLamps />
        <PushButton
          label="KEYS"
          lit={keysArmed}
          tone="red"
          face={keysArmed ? "red" : undefined}
          disabled={(!canCommand || !!blocked) && !keysArmed}
          onPress={() => (keysArmed ? keyboard.disarm() : keyboard.arm())}
          title={blocked ?? "Keyboard control: W/S pitch, A/D yaw, Q/E roll, I/K J/L H/N translate (driving: W/S A/D B C), Caps Lock fine, Esc safes"}
        />
        <PushButton label="LINK" onPress={props.onConn} />
        <PushButton label="LAYOUT" lit={editing} tone="amber" onPress={() => layout.setEditing(!editing)} title="Edit tabs and panels: add, move, resize, group, copy; roles and the default layout" />
        <PushButton label="CRT" lit={props.crt} onPress={() => props.setCrt(!props.crt)} title="Toggle scanline / flicker overlay" />
      </div>
    </header>
  );
}

function Brand() {
  return (
    <div className="brand">
      <div className="brand-patch" aria-hidden>
        <svg viewBox="0 0 32 32" width="30" height="30">
          <circle cx="16" cy="16" r="6" fill="#33ff66" opacity="0.8" />
          <ellipse cx="16" cy="16" rx="14" ry="5" fill="none" stroke="#ffb000" strokeWidth="1.5" transform="rotate(-25 16 16)" />
          <circle cx="28" cy="11" r="1.8" fill="#fff" />
        </svg>
      </div>
      <div>
        <div className="brand-title">MISSION CONTROL</div>
        <div className="brand-sub">TELEMACHUS GROUND STATION</div>
      </div>
    </div>
  );
}

const upper = (v: TelemetryValue | undefined, none: string) => (typeof v === "string" ? v.toUpperCase() : none);

/** The craft this browser follows; opens the craft picker. */
function CraftBox({ onOpen }: { onOpen: () => void }) {
  const { name, body, situation } = useNamedTelemetry({ name: K.name, body: K.body, situation: K.situation });
  const craft = useSession((s) => s.craft);
  const canChoose = useSession((s) => !!s.links[KRPC]);
  return (
    <button
      className="screen craft-box"
      style={{ fontSize: 17, padding: "4px 10px", minWidth: 220 }}
      onClick={onOpen}
      title={canChoose ? "Choose which craft this browser follows" : "Turn on kRPC in the LINK dialog to follow other craft"}
    >
      <div>
        {craft.lost ? `${(craft.selectionName ?? "CRAFT").toUpperCase()} — LOST` : upper(name, "NO VESSEL")}
        {canChoose && !craft.lost && <span className={`badge ${craft.followsActive ? "green" : "amber"}`}>{craft.followsActive ? "ACTIVE" : "REMOTE"}</span>}
      </div>
      <div className="dim">
        {upper(body, "----")} · {upper(situation, "----")}
        {canChoose && " · ▾ CRAFT"}
      </div>
    </button>
  );
}

/** Signal from the craft, then a lamp for each optional link that is switched on. */
function LinkLamps() {
  const { code, linkOk } = useSignal();
  const links = useSession((s) => s.links);
  const main = Object.values(links).find((l) => l.fallback);
  return (
    <>
      <div style={{ width: 92 }}>
        <Lamp
          label={!linkOk ? "LOS" : code === 0 ? "AOS" : (SIGNAL_TEXT[code] ?? "SIG")}
          on
          color={!linkOk ? "red" : code === 0 ? "green" : "amber"}
          blink={!linkOk}
          title={main && `${main.label} link ${main.state}`}
        />
      </div>
      {Object.values(links)
        .filter((l) => !l.fallback)
        .map((l) => (
          <div key={l.id} style={{ width: 76 }}>
            <Lamp label={l.label.toUpperCase()} on color={l.state === "open" ? "green" : l.state === "connecting" || l.state === "reconnecting" ? "amber" : "red"} blink={l.state !== "open"} title={`${l.label} link ${l.state}`} />
          </div>
        ))}
    </>
  );
}
