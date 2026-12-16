import { useEffect, useRef, useState } from "react";
import { K } from "./api/keys";
import { SIGNAL_TEXT, asNumber } from "./api/protocol";
import { connect, disconnect, useMC, useSignal, useTelemetry } from "./state/store";
import { Lamp, Panel, PushButton, SevenSeg } from "./ui/components";
import { CRTOverlay } from "./ui/instruments";
import { fmtMET, fmtUT } from "./ui/format";
import { Kit } from "./Kit";
import { setArmed, useKeyboardFlightControl, useManual } from "./state/manual";
import { useControlScheme } from "./state/controlScheme";
import { useDrive, useKeyboardDriveControl, useTripOdometer } from "./state/drive";
import { CraftPicker } from "./ui/craftPicker";
import { DEFAULT_KRPC, hostOf } from "./links/hub";
import { DEFAULT_JRTI, setJrtiSettings, useCameraStore } from "./state/cameras";
import { startOps, useMyRole, useOps, useRoles } from "./state/ops";
import { startAutoLinks } from "./state/autoLinks";
import { canSeeTab } from "../shared/ops/roles";
import { JoinDialog, PollBanner, RoleChip } from "./ui/opsChrome";
import type { TabDef } from "../shared/config/model";
import { removeItem } from "../shared/config/model";
import { clearSelected, editTabs, loadServerDefault, redo, setEditing, undo, useTabs, useUi } from "./state/ui";
import { TabView, dropAt, dragging } from "./ui/grid";
import { EditBar, EditorDialogs, addTabInteractive } from "./ui/editor";
import { openTabDialog } from "./ui/editorState";

/** Tabs this browser shows: all of them while editing, else those open to everyone, to this role, or all (allTabs). */
function useVisibleTabs(): TabDef[] {
  const tabs = useTabs();
  const role = useMyRole();
  const roles = useRoles();
  const editing = useUi((s) => s.editing);
  if (editing) return tabs;
  return tabs.filter((t) => canSeeTab(roles, role, t.roles));
}

function useHash(): [string, (h: string) => void] {
  const get = () => location.hash.replace(/^#\/?/, "");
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
  useEffect(() => startOps(), []);
  useEffect(() => startAutoLinks(), []);
  useEffect(() => void loadServerDefault(), []);
  const [showJoin, setShowJoin] = useState(false);
  // A new browser (never joined) is asked for its console once the hub answers. Asked once per page load.
  const needsRole = useOps((s) => s.connected && !s.identity);
  const prompted = useRef(false);
  useEffect(() => {
    if (!needsRole || prompted.current) return;
    prompted.current = true;
    setShowJoin(true);
  }, [needsRole]);
  const stations = useVisibleTabs();
  const editing = useUi((s) => s.editing);

  const active = stations.find((s) => s.id === station) ?? stations[0];
  return (
    <div className="shell">
      <TopBar onConn={() => setShowConn(true)} onCraft={() => (useMC.getState().krpc.enabled ? setShowCraft(true) : setShowConn(true))} onRole={() => setShowJoin(true)} crt={crt} setCrt={setCrt} />
      <PollBanner />
      <TabBar tabs={stations} active={active?.id} onPick={setStation} editing={editing} />
      <main className="station" role="tabpanel" onClick={editing ? () => clearSelected() : undefined}>
        {station === "kit" ? <Kit /> : active ? <TabView key={active.id} tab={active} editBar={<EditBar tab={active} />} /> : <div className="screen amber">NO TABS FOR THIS ROLE. OPEN LAYOUT TO ADD ONE.</div>}
      </main>
      <StatusBar />
      <HotKeys onStation={(i) => stations[i] && setStation(stations[i].id)} />
      <EditKeys />
      {showConn && <ConnectDialog onClose={() => setShowConn(false)} />}
      {showJoin && <JoinDialog onClose={() => setShowJoin(false)} />}
      {showCraft && <CraftPicker onClose={() => setShowCraft(false)} />}
      <EditorDialogs />
      <CRTOverlay enabled={crt} />
    </div>
  );
}

/** The tab strip. In layout edit: drag tabs to reorder, ✎ for settings, + TAB, and drop a panel on a tab to send it there. */
function TabBar(props: { tabs: TabDef[]; active?: string; onPick: (id: string) => void; editing: boolean }) {
  const [over, setOver] = useState<string | null>(null);
  const draggingTab = useRef<string | null>(null);
  return (
    <nav className={`tabs ${props.editing ? "tabs-editing" : ""}`} role="tablist" aria-label="Stations">
      {props.tabs.map((s, i) => (
        <button
          key={s.id}
          role="tab"
          className={`tab ${over === s.id ? "drop-over" : ""} ${s.roles?.length ? "restricted" : ""}`}
          aria-selected={s.id === props.active}
          onClick={() => props.onPick(s.id)}
          onDoubleClick={props.editing ? () => openTabDialog(s.id) : undefined}
          title={props.editing ? "Drag to reorder · double-click or ✎ for settings · drop a panel here to move it to this tab (Ctrl: copy)" : `Alt+${i + 1}`}
          draggable={props.editing}
          onDragStart={(e) => {
            draggingTab.current = s.id;
            e.dataTransfer.setData("application/x-mc-tab", s.id);
          }}
          onDragEnd={() => (draggingTab.current = null)}
          onDragOver={(e) => {
            if (!props.editing) return;
            const t = e.dataTransfer.types;
            if (!t.includes("application/x-mc-tab") && !t.includes("application/x-mc-item") && !t.includes("application/x-mc-new")) return;
            e.preventDefault();
            setOver(s.id);
          }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => {
            setOver(null);
            const tabId = e.dataTransfer.getData("application/x-mc-tab") || draggingTab.current;
            if (tabId) {
              e.preventDefault();
              if (tabId !== s.id) editTabs((tabs) => moveTabTo(tabs, tabId, s.id));
              return;
            }
            if (dragging.id || dragging.newType || e.dataTransfer.types.includes("application/x-mc-item")) {
              dropAt(e, { tab: s.id });
              props.onPick(s.id);
            }
          }}
        >
          {s.name}
          <small>{s.sub}</small>
          {props.editing && (
            <span
              className="tab-edit"
              role="button"
              aria-label={`Settings for ${s.name}`}
              onClick={(e) => {
                e.stopPropagation();
                openTabDialog(s.id);
              }}
            >
              ✎
            </span>
          )}
        </button>
      ))}
      {props.editing && (
        <button className="tab tab-add" onClick={addTabInteractive} title="Add a tab">
          + TAB
          <small>NEW STATION</small>
        </button>
      )}
    </nav>
  );
}

function moveTabTo(tabs: TabDef[], id: string, target: string): TabDef[] {
  const from = tabs.findIndex((t) => t.id === id);
  const to = tabs.findIndex((t) => t.id === target);
  if (from < 0 || to < 0) return tabs;
  const next = [...tabs];
  const [t] = next.splice(from, 1);
  next.splice(to, 0, t);
  return next;
}

/** Layout edit shortcuts: Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y), Delete removes the selection, Esc clears it. */
function EditKeys() {
  const editing = useUi((s) => s.editing);
  useEffect(() => {
    if (!editing) return;
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        const sel = useUi.getState().selected;
        if (!sel.length) return;
        e.preventDefault();
        editTabs((t) => sel.reduce((acc, id) => removeItem(acc, id), t));
        clearSelected();
      } else if (e.key === "Escape") clearSelected();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [editing]);
  return null;
}

function TopBar(props: { onConn: () => void; onCraft: () => void; onRole: () => void; crt: boolean; setCrt: (b: boolean) => void }) {
  const [met, ut, name, body, sit] = useTelemetry([K.missionTime, K.ut, K.name, K.body, K.situation]);
  const link = useMC((s) => s.link);
  const { code, canCommand } = useSignal();
  const editing = useUi((s) => s.editing);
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
        <RoleChip onOpen={props.onRole} />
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
        <PushButton label="LAYOUT" lit={editing} tone="amber" onPress={() => setEditing(!editing)} title="Edit tabs and panels: add, move, resize, group, copy; roles and the default layout" />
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
        {armed ? keysText : "ALT+1..9 STATIONS"}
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
              // A checkbox the operator changed is a choice; one left alone keeps following the game (auto).
              connect(hp, { enabled: kOn, address: kAddr.trim(), port: Number(kPort) || DEFAULT_KRPC.port, auto: !!saved.auto && kOn === saved.enabled });
              setJrtiSettings({ enabled: jOn, host: jHost.trim(), port: Number(jPort) || DEFAULT_JRTI.port, auto: !!jrti.auto && jOn === jrti.enabled });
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
