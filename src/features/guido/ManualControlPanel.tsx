import { useStore } from "zustand";
import { useKeyboard, useService, useServices, useSignal } from "../../app/hooks";
import { Lamp, PushButton } from "../../ui/components";
import { flightControl } from "./FlightControl";
import type { Axes } from "./manual";

const KEY_ROWS: [string, string][][] = [
  [["Q", "ROLL L"], ["W", "PITCH DN"], ["E", "ROLL R"], ["", ""], ["", ""], ["I", "DOWN"], ["", ""]],
  [["A", "YAW L"], ["S", "PITCH UP"], ["D", "YAW R"], ["", ""], ["J", "LEFT"], ["K", "UP"], ["L", "RIGHT"]],
  [["", ""], ["", ""], ["", ""], ["", ""], ["H", "FWD"], ["N", "BACK"], ["", ""]],
];

/** Keyboard / mouse manual control through Telemachus fly-by-wire (see FlightControl.ts). */
export function ManualControlPanel() {
  const { canCommand } = useSignal();
  const { keyboard } = useServices();
  const flight = useService(flightControl);
  const armed = useKeyboard((s) => s.armed && s.scheme === flight.id);
  const held = useKeyboard((s) => s.held);
  const fine = useKeyboard((s) => s.fine);
  const { engaged, sliders, output: out } = useStore(flight.store);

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
        onChange={(e) => flight.setSlider(k, Number(e.target.value))}
        onPointerUp={() => flight.setSlider(k, 0)}
        onKeyUp={() => flight.setSlider(k, 0)}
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
          disabled={!canCommand}
          onPress={() => (armed ? keyboard.disarm() : keyboard.arm(flight.id))}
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
                <div key={j} className={`key ${armed && held.includes(k.toLowerCase()) ? "down" : ""} ${armed ? "" : "safe"}`} title={label}>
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
