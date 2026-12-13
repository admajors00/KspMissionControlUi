import { CMD, K, MECHJEB, SAS_MODES, SAS_SHORT } from "../api/keys";
import { action, asBool, asNumber } from "../api/protocol";
import { send, useSignal, useTelemetry } from "../state/store";
import { Axes, setArmed, setSlider, useManual } from "../state/manual";
import { setControlScheme, useControlScheme } from "../state/controlScheme";
import { useNavMarkers } from "../ui/useNavMarkers";
import { Lamp, Panel, PushButton, Rotary, SevenSeg } from "../ui/components";
import { Navball } from "../ui/instruments";
import { fmtNum } from "../ui/format";
import { SystemToggle } from "./common";
import { StationGrid } from "../ui/layout";

export function GuidoConsole() {
  const { canCommand } = useSignal();
  const [hdg, pitch, roll, sasMode, mods] = useTelemetry([K.heading, K.pitch, K.roll, K.sasMode, K.mods]);
  const mj = typeof mods === "object" && mods && !Array.isArray(mods) && asBool(mods.mechjeb) === true;
  const mode = typeof sasMode === "string" ? sasMode : undefined;
  const manualOut = useManual((s) => s.output);
  const nav = useNavMarkers();
  return (
    <StationGrid station="guido">
      <Panel title="FLIGHT DIRECTOR / ATTITUDE INDICATOR" className="span-5">
        <div style={{ display: "grid", placeItems: "center" }}>
          <Navball
            heading={asNumber(hdg)}
            pitch={asNumber(pitch)}
            roll={asNumber(roll)}
            size={300}
            input={manualOut}
            markers={nav.markers}
            speed={nav.speed}
          />
          <div className="nav-mode" role="group" aria-label="Navball speed mode">
            {(["AUTO", "SRF", "ORB"] as const).map((m) => (
              <button key={m} className={`cam-btn ${nav.mode === m ? "on" : ""}`} aria-pressed={nav.mode === m} onClick={() => nav.setMode(m)}>
                {m === "AUTO" ? "AUTO" : m === "SRF" ? "SURFACE" : "ORBIT"}
              </button>
            ))}
          </div>
        </div>
        <div className="row">
          <SevenSeg label="HDG" value={fmtNum(asNumber(hdg), 1)} unit="°" tone="green" />
          <SevenSeg label="PITCH" value={fmtNum(asNumber(pitch), 1)} unit="°" tone="green" />
          <SevenSeg label="ROLL" value={fmtNum(asNumber(roll), 1)} unit="°" tone="green" />
        </div>
      </Panel>

      <Panel title="STABILITY AUGMENTATION" className="span-4">
        <div className="row">
          <SystemToggle label="SAS" cmd={CMD.sas} stateKey={K.sasValue} />
          <SystemToggle label="RCS" cmd={CMD.rcs} stateKey={K.rcsValue} />
        </div>
        <Rotary
          label="SAS MODE SELECT"
          options={SAS_MODES.map((m) => ({ value: m, label: SAS_SHORT[m] }))}
          value={canCommand ? mode : undefined}
          disabled={!canCommand}
          onSelect={(m) => send(action(CMD.setSASMode, m))}
          sweep={300}
        />
        <div className="screen" style={{ textAlign: "center" }}>
          MODE: {canCommand ? mode?.toUpperCase() ?? "----" : "----"}
        </div>
      </Panel>

      <Panel title="MECHJEB SMART A.S.S." className="span-3">
        {mj ? (
          <div className="btn-grid" style={{ gridTemplateColumns: "repeat(2, 1fr)" }}>
            {MECHJEB.map(([cmd, label]) => (
              <PushButton key={cmd} label={label} onPress={() => send(cmd)} disabled={!canCommand} face={cmd === "mj.smartassoff" ? "red" : undefined} />
            ))}
          </div>
        ) : (
          <div className="screen amber">MECHJEB NOT DETECTED (a.mods.mechjeb)</div>
        )}
      </Panel>

      <Panel title="MANUAL CONTROL — KEYBOARD / FLY-BY-WIRE" className="span-12" hazard>
        <ManualControl enabled={canCommand} />
      </Panel>
    </StationGrid>
  );
}

const KEY_ROWS: [string, string][][] = [
  [["Q", "ROLL L"], ["W", "PITCH DN"], ["E", "ROLL R"], ["", ""], ["", ""], ["I", "DOWN"], ["", ""]],
  [["A", "YAW L"], ["S", "PITCH UP"], ["D", "YAW R"], ["", ""], ["J", "LEFT"], ["K", "UP"], ["L", "RIGHT"]],
  [["", ""], ["", ""], ["", ""], ["", ""], ["H", "FWD"], ["N", "BACK"], ["", ""]],
];

/** Keyboard / mouse manual control through Telemachus fly-by-wire (see state/manual.ts). */
function ManualControl({ enabled }: { enabled: boolean }) {
  const keysArmed = useManual((s) => s.armed);
  const scheme = useControlScheme((s) => s.scheme);
  const armed = keysArmed && scheme === "flight";
  const engaged = useManual((s) => s.engaged);
  const held = useManual((s) => s.held);
  const fine = useManual((s) => s.fine);
  const sliders = useManual((s) => s.sliders);
  const out = useManual((s) => s.output);

  const slider = (k: keyof Axes, label: string, step = 0.05) => (
    <label className="field" style={{ flex: 1 }}>
      {label} {out[k].toFixed(2)}
      <input
        type="range"
        min={-1}
        max={1}
        step={step}
        value={sliders[k]}
        disabled={!armed}
        onChange={(e) => setSlider(k, Number(e.target.value))}
        onPointerUp={() => setSlider(k, 0)}
        onKeyUp={() => setSlider(k, 0)}
      />
    </label>
  );

  return (
    <div className="row" style={{ alignItems: "flex-start" }}>
      <div className="panel-body" style={{ flex: "0 0 190px" }}>
        <PushButton
          label={armed ? "KEYS ARMED — SAFE" : "ARM KEYBOARD"}
          lit={armed}
          tone="red"
          face={armed ? "red" : undefined}
          disabled={!enabled}
          onPress={() => {
            if (armed) return setArmed(false);
            setControlScheme("flight");
            setArmed(true);
          }}
          title="Esc also safes the keyboard"
        />
        <div className="annunciators" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <Lamp label="FBW" on={engaged} color="red" title="Fly-by-wire overriding pilot input (only while there is input)" />
          <Lamp label="FINE" on={armed && fine} color="amber" title="Caps Lock: fine control, 25% rotation" />
        </div>
      </div>
      <div className="keypad" aria-label="Flight keys" style={{ flex: "0 0 auto" }}>
        {KEY_ROWS.map((row, i) => (
          <div className="keypad-row" key={i}>
            {row.map(([k, label], j) =>
              k ? (
                <div key={j} className={`key ${held.includes(k.toLowerCase()) ? "down" : ""} ${armed ? "" : "safe"}`} title={label}>
                  <b>{k}</b>
                  <span>{label}</span>
                </div>
              ) : (
                <div key={j} className="key gap" />
              ),
            )}
          </div>
        ))}
      </div>
      <div className="panel-body" style={{ flex: "1 1 320px" }}>
        <div className="row">
          {slider("pitch", "PITCH")}
          {slider("yaw", "YAW")}
          {slider("roll", "ROLL")}
        </div>
        <div className="row">
          {slider("x", "X (+L)", 1)}
          {slider("y", "Y (+UP)", 1)}
          {slider("z", "Z (+BACK)", 1)}
        </div>
        <p className="dim" style={{ margin: 0, fontSize: 11, lineHeight: 1.4 }}>
          ARMED KEYS WORK ON EVERY STATION: W/S PITCH · A/D YAW · Q/E ROLL · I/K DOWN/UP · J/L LEFT/RIGHT · H/N FWD/BACK · CAPS LOCK FINE · ESC SAFES.
          FLY-BY-WIRE ENGAGES ONLY WHILE A KEY OR SLIDER IS ACTIVE, THEN HANDS CONTROL BACK TO KSP. TRANSLATION NEEDS RCS ON.
        </p>
      </div>
    </div>
  );
}
