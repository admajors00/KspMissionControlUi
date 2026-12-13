import { useEffect, useState } from "react";
import { K } from "./api/keys";
import { SIGNAL_TEXT, asNumber } from "./api/protocol";
import { connect, disconnect, useMC, useSignal, useTelemetry } from "./state/store";
import { Lamp, Panel, PushButton, SevenSeg } from "./ui/components";
import { CRTOverlay } from "./ui/instruments";
import { fmtMET, fmtUT } from "./ui/format";
import { FlightConsole } from "./consoles/Flight";
import { CapcomConsole } from "./consoles/Capcom";
import { BoosterConsole } from "./consoles/Booster";
import { GuidoConsole } from "./consoles/Guido";
import { FidoConsole } from "./consoles/Fido";
import { EecomConsole } from "./consoles/Eecom";
import { IncoConsole } from "./consoles/Inco";
import { RetroConsole } from "./consoles/Retro";
import { Kit } from "./Kit";
import { setEditing, useLayout } from "./state/layout";
import { setArmed, useKeyboardFlightControl, useManual } from "./state/manual";
import { useControlScheme } from "./state/controlScheme";
import { useDrive, useKeyboardDriveControl, useTripOdometer } from "./state/drive";
import { RoverConsole } from "./consoles/Rover";
import { CraftPicker } from "./ui/craftPicker";
import { DEFAULT_KRPC, hostOf } from "./links/hub";
import { DEFAULT_JRTI, setJrtiSettings, useCameraStore } from "./state/cameras";

const STATIONS = [
  { id: "flight", name: "FLIGHT", sub: "OVERVIEW", C: FlightConsole },
  { id: "capcom", name: "CAPCOM", sub: "COMMAND", C: CapcomConsole },
  { id: "booster", name: "BOOSTER", sub: "PROPULSION", C: BoosterConsole },
  { id: "guido", name: "GUIDO", sub: "GUIDANCE", C: GuidoConsole },
  { id: "fido", name: "FIDO", sub: "FLT DYNAMICS", C: FidoConsole },
  { id: "eecom", name: "EECOM", sub: "ENVIRONMENT", C: EecomConsole },
  { id: "retro", name: "RETRO", sub: "TIME / LANDING", C: RetroConsole },
  { id: "inco", name: "INCO", sub: "COMMS / API", C: IncoConsole },
  { id: "rover", name: "ROVER", sub: "SURFACE DRIVE", C: RoverConsole },
] as const;

function useHash(): [string, (h: string) => void] {
  const get = () => location.hash.replace(/^#\/?/, "") || "flight";
  const [h, setH] = useState(get);
  useEffect(() => {
    const on = () => setH(get());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return [h, (x) => (location.hash = `/${x}`)];
}

export function App() {
  const [station, setStation] = useHash();
  const [crt, setCrt] = useState(() => localStorage.getItem("mc.crt") !== "0");
  const [showConn, setShowConn] = useState(false);
  const [showCraft, setShowCraft] = useState(false);
  useEffect(() => {
    connect();
    return () => disconnect();
  }, []);
  useEffect(() => localStorage.setItem("mc.crt", crt ? "1" : "0"), [crt]);
  useKeyboardFlightControl();
  useKeyboardDriveControl();
  useTripOdometer();

  const active = STATIONS.find((s) => s.id === station);
  return (
    <div className="shell">
      <TopBar onConn={() => setShowConn(true)} onCraft={() => (useMC.getState().krpc.enabled ? setShowCraft(true) : setShowConn(true))} crt={crt} setCrt={setCrt} />
      <nav className="tabs" role="tablist" aria-label="Stations">
        {STATIONS.map((s, i) => (
          <button key={s.id} role="tab" className="tab" aria-selected={s.id === station} onClick={() => setStation(s.id)} title={`Alt+${i + 1}`}>
            {s.name}
            <small>{s.sub}</small>
          </button>
        ))}
      </nav>
      <main className="station" role="tabpanel">
        {station === "kit" ? <Kit /> : active ? <active.C /> : <FlightConsole />}
      </main>
      <StatusBar />
      <HotKeys onStation={(i) => STATIONS[i] && setStation(STATIONS[i].id)} />
      {showConn && <ConnectDialog onClose={() => setShowConn(false)} />}
      {showCraft && <CraftPicker onClose={() => setShowCraft(false)} />}
      <CRTOverlay enabled={crt} />
    </div>
  );
}

function TopBar(props: { onConn: () => void; onCraft: () => void; crt: boolean; setCrt: (b: boolean) => void }) {
  const [met, ut, name, body, sit] = useTelemetry([K.missionTime, K.ut, K.name, K.body, K.situation]);
  const link = useMC((s) => s.link);
  const { code, canCommand } = useSignal();
  const editing = useLayout((s) => s.editing);
  const keysArmed = useManual((s) => s.armed);
  const krpcOn = useMC((s) => s.krpc.enabled);
  const krpcLink = useMC((s) => s.krpcLink);
  const craft = useMC((s) => s.craft);
  return (
    <header className="topbar">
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
      <div className="top-clocks">
        <SevenSeg label="MET" value={fmtMET(asNumber(met))} tone="green" />
        <SevenSeg label="UT" value={fmtUT(asNumber(ut)).replace(/[YD]/g, "")} size="small" />
        <button
          className="screen craft-box"
          style={{ fontSize: 17, padding: "4px 10px", minWidth: 220 }}
          onClick={props.onCraft}
          title={krpcOn ? "Choose which craft this browser follows" : "Turn on kRPC in the LINK dialog to follow other craft"}
        >
          <div>
            {craft.lost ? `${(craft.selectionName ?? "CRAFT").toUpperCase()} — LOST` : typeof name === "string" ? name.toUpperCase() : "NO VESSEL"}
            {krpcOn && !craft.lost && <span className={`badge ${craft.followsActive ? "green" : "amber"}`}>{craft.followsActive ? "ACTIVE" : "REMOTE"}</span>}
          </div>
          <div className="dim">
            {typeof body === "string" ? body.toUpperCase() : "----"} · {typeof sit === "string" ? sit.toUpperCase() : "----"}
            {krpcOn && " · ▾ CRAFT"}
          </div>
        </button>
      </div>
      <div className="top-right">
        <div style={{ width: 92 }}>
          <Lamp label={link === "open" || krpcLink === "open" ? (code === 0 ? "AOS" : SIGNAL_TEXT[code] ?? "SIG") : "LOS"} on color={link === "open" || krpcLink === "open" ? (code === 0 ? "green" : "amber") : "red"} blink={link !== "open" && krpcLink !== "open"} title={`Telemachus link ${link}`} />
        </div>
        {krpcOn && (
          <div style={{ width: 76 }}>
            <Lamp label="KRPC" on color={krpcLink === "open" ? "green" : krpcLink === "connecting" || krpcLink === "reconnecting" ? "amber" : "red"} blink={krpcLink !== "open"} title={`kRPC link ${krpcLink}`} />
          </div>
        )}
        <PushButton
          label="KEYS"
          lit={keysArmed}
          tone="red"
          face={keysArmed ? "red" : undefined}
          disabled={!canCommand && !keysArmed}
          onPress={() => setArmed(!keysArmed)}
          title="Keyboard flight control: W/S pitch, A/D yaw, Q/E roll, I/K J/L H/N translate, Caps Lock fine, Esc safes"
        />
        <PushButton label="LINK" onPress={props.onConn} />
        <PushButton label="LAYOUT" lit={editing} tone="amber" onPress={() => setEditing(!editing)} title="Move, resize, hide and add panels; edit data fields" />
        <PushButton label="CRT" lit={props.crt} onPress={() => props.setCrt(!props.crt)} title="Toggle scanline / flicker overlay" />
      </div>
    </header>
  );
}

function StatusBar() {
  const link = useMC((s) => s.link);
  const hostPort = useMC((s) => s.hostPort);
  const rate = useMC((s) => s.rate);
  const last = useMC((s) => s.log[s.log.length - 1]);
  const armed = useManual((s) => s.armed);
  const held = useManual((s) => s.held);
  const engaged = useManual((s) => s.engaged);
  const scheme = useControlScheme((s) => s.scheme);
  const driveHeld = useDrive((s) => s.held);
  const cruise = useDrive((s) => s.cruise);
  const keysText =
    scheme === "drive"
      ? `KEYS ARMED · DRIVE${cruise.on ? ` · CRUISE ${cruise.target.toFixed(0)}` : ""}${driveHeld.length ? " · " + driveHeld.join(" ").toUpperCase() : ""} · ESC SAFES`
      : `KEYS ARMED${engaged ? " · FBW" : ""}${held.length ? " · " + held.join(" ").toUpperCase() : ""} · ESC SAFES`;
  return (
    <footer className="statusbar">
      <span>
        GND {hostPort} · {link.toUpperCase()} · {rate}MS
      </span>
      <span className="ticker">
        {last ? `${last.dir === "up" ? "▲" : "◆"} ${last.text} ${last.status ? last.status.toUpperCase() : ""} ${last.detail ?? ""}` : "STANDING BY"}
      </span>
      <span className={armed ? "keys-armed" : ""}>
        {armed ? keysText : `ALT+1..${STATIONS.length} STATIONS`}
      </span>
    </footer>
  );
}

function HotKeys({ onStation }: { onStation: (i: number) => void }) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.altKey && /^[1-9]$/.test(e.key)) {
        e.preventDefault();
        onStation(Number(e.key) - 1);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [onStation]);
  return null;
}

function ConnectDialog({ onClose }: { onClose: () => void }) {
  const hostPort = useMC((s) => s.hostPort);
  const saved = useMC((s) => s.krpc);
  const krpcLink = useMC((s) => s.krpcLink);
  const krpcError = useMC((s) => s.krpcError);
  const [hp, setHp] = useState(hostPort);
  const [kOn, setKOn] = useState(saved.enabled);
  const [kAddr, setKAddr] = useState(saved.address);
  const [kPort, setKPort] = useState(String(saved.port));
  const jrti = useCameraStore((s) => s.jrti);
  const [jOn, setJOn] = useState(jrti.enabled);
  const [jHost, setJHost] = useState(jrti.host);
  const [jPort, setJPort] = useState(String(jrti.port));
  return (
    <div className="modal-scrim" role="dialog" aria-modal="true" aria-label="Ground station link" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="modal">
        <Panel title="GROUND STATION LINK" hazard>
          <form
            className="panel-body"
            onSubmit={(e) => {
              e.preventDefault();
              connect(hp, { enabled: kOn, address: kAddr.trim(), port: Number(kPort) || DEFAULT_KRPC.port });
              setJrtiSettings({ enabled: jOn, host: jHost.trim(), port: Number(jPort) || DEFAULT_JRTI.port });
              onClose();
            }}
          >
            <label className="field">
              TELEMACHUS — KSP HOST : PORT
              <input autoFocus value={hp} onChange={(e) => setHp(e.target.value)} placeholder="localhost:8085" />
            </label>
            <p className="dim" style={{ margin: 0, fontSize: 12, lineHeight: 1.4 }}>
              CONNECTS TO ws://HOST:PORT/datalink. FOR A REMOTE PC, SET IPADDRESS IN TELEMACHUS config.xml (DEFAULT 0.0.0.0) AND OPEN PORT 8085.
              A VESSEL MUST CARRY A TELEMACHUS ANTENNA THAT IS POWERED AND ACTIVE.
            </p>
            <label className="field check-row">
              <input type="checkbox" checked={kOn} onChange={(e) => setKOn(e.target.checked)} />
              KRPC — SEE AND FLY ANY CRAFT IN PHYSICS RANGE
            </label>
            {kOn && (
              <>
                <div className="row">
                  <label className="field" style={{ flex: 3 }}>
                    KRPC HOST
                    <input value={kAddr} onChange={(e) => setKAddr(e.target.value)} placeholder={`${hostOf(hp)} (same as Telemachus)`} />
                  </label>
                  <label className="field" style={{ flex: 1 }}>
                    WEBSOCKETS PORT
                    <input value={kPort} inputMode="numeric" onChange={(e) => setKPort(e.target.value.replace(/\D/g, ""))} placeholder="50001" />
                  </label>
                </div>
                <p className="dim" style={{ margin: 0, fontSize: 12, lineHeight: 1.4 }}>
                  NEEDS KRPC 0.8+ WITH ITS "PROTOBUF OVER WEBSOCKETS" SERVER RUNNING (PORT 50001 BY DEFAULT). FROM ANOTHER PC: SET THE SERVER'S ADDRESS TO
                  "ANY" AND ADD THIS PAGE'S ORIGIN ({typeof location !== "undefined" ? location.origin.toUpperCase() : ""}) TO ITS ORIGINS. TELEMACHUS STILL
                  PROVIDES CAMERAS AND THE VALUES KRPC DOESN'T.
                </p>
                {saved.enabled && krpcLink !== "open" && krpcError && <div className="screen amber">KRPC: {krpcError.toUpperCase()}</div>}
              </>
            )}
            <label className="field check-row">
              <input type="checkbox" checked={jOn} onChange={(e) => setJOn(e.target.checked)} />
              JRTI — LIVE HULLCAM VIDEO (JUST READ THE INSTRUCTIONS MOD)
            </label>
            {jOn && (
              <>
                <div className="row">
                  <label className="field" style={{ flex: 3 }}>
                    JRTI HOST
                    <input value={jHost} onChange={(e) => setJHost(e.target.value)} placeholder={`${hostOf(hp)} (same as Telemachus)`} />
                  </label>
                  <label className="field" style={{ flex: 1 }}>
                    PORT
                    <input value={jPort} inputMode="numeric" onChange={(e) => setJPort(e.target.value.replace(/\D/g, ""))} placeholder="8080" />
                  </label>
                </div>
                <p className="dim" style={{ margin: 0, fontSize: 12, lineHeight: 1.4 }}>
                  STREAMS HULLCAM VDS CAMERAS ON EVERY LOADED CRAFT AS LIVE VIDEO (DEFAULT 1280×720, UP TO 30 FPS — SET IN JRTI'S SETTINGS, CTRL+ALT+F8).
                  TURN ON "AUTO-STREAM NEW CAMERAS" THERE, OR OPEN CAMERAS WITH CTRL+ALT+F7. CAMERA MONITORS LIST JRTI FEEDS FIRST.
                </p>
              </>
            )}
            <div className="row">
              <PushButton label="CANCEL" onPress={onClose} />
              <button className="pb amber-face" type="submit">
                <span className="pip" />
                ACQUIRE
              </button>
            </div>
          </form>
        </Panel>
      </div>
    </div>
  );
}
