import { useEffect, useRef, useState } from "react";
import { CMD, K, MECHJEB, SAS_MODES, SAS_SHORT } from "../api/keys";
import { action, asBool, asNumber } from "../api/protocol";
import { getClient, send, useSignal, useTelemetry } from "../state/store";
import { Panel, PushButton, Rotary, SevenSeg } from "../ui/components";
import { Navball } from "../ui/instruments";
import { fmtNum } from "../ui/format";
import { SystemToggle } from "./common";
import { StationGrid } from "../ui/layout";

export function GuidoConsole() {
  const { canCommand } = useSignal();
  const [hdg, pitch, roll, sasMode, mods] = useTelemetry([K.heading, K.pitch, K.roll, K.sasMode, K.mods]);
  const mj = typeof mods === "object" && mods && !Array.isArray(mods) && asBool(mods.mechjeb) === true;
  const mode = typeof sasMode === "string" ? sasMode : undefined;
  return (
    <StationGrid station="guido">
      <Panel title="FLIGHT DIRECTOR / ATTITUDE INDICATOR" className="span-5">
        <div style={{ display: "grid", placeItems: "center" }}>
          <Navball heading={asNumber(hdg)} pitch={asNumber(pitch)} roll={asNumber(roll)} size={300} />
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

      <Panel title="MANUAL ATTITUDE — FLY-BY-WIRE" className="span-12" hazard>
        <FlyByWire enabled={canCommand} />
      </Panel>
    </StationGrid>
  );
}

/** Armed-only stick: drives v.setAttitude while armed, always releases with v.setFbW[0]. */
function FlyByWire({ enabled }: { enabled: boolean }) {
  const [armed, setArmed] = useState(false);
  const [att, setAtt] = useState({ p: 0, y: 0, r: 0 });
  const attRef = useRef(att);
  attRef.current = att;

  useEffect(() => {
    if (!armed) return;
    void send(action(CMD.setFbW, 1));
    const t = setInterval(() => {
      const { p, y, r } = attRef.current;
      // high-rate stick input bypasses the log to keep it readable
      void getClient()?.run(action(CMD.setAttitude, p.toFixed(2), y.toFixed(2), r.toFixed(2)));
    }, 150);
    const release = () => getClient()?.run(action(CMD.setFbW, 0));
    window.addEventListener("beforeunload", release);
    return () => {
      clearInterval(t);
      window.removeEventListener("beforeunload", release);
      void send(action(CMD.setFbW, 0));
    };
  }, [armed]);

  useEffect(() => {
    if (!enabled) setArmed(false);
  }, [enabled]);

  useEffect(() => {
    if (!armed) return;
    const keys: Record<string, [keyof typeof att, number]> = {
      w: ["p", 1], s: ["p", -1], a: ["y", -1], d: ["y", 1], q: ["r", -1], e: ["r", 1],
    };
    const down = (e: KeyboardEvent) => {
      const m = keys[e.key.toLowerCase()];
      if (!m || (e.target as HTMLElement)?.tagName === "INPUT") return;
      setAtt((a) => ({ ...a, [m[0]]: m[1] }));
    };
    const up = (e: KeyboardEvent) => {
      const m = keys[e.key.toLowerCase()];
      if (m) setAtt((a) => ({ ...a, [m[0]]: 0 }));
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [armed]);

  const axis = (k: "p" | "y" | "r", label: string) => (
    <label className="field" style={{ flex: 1 }}>
      {label} {att[k].toFixed(2)}
      <input
        type="range"
        min={-1}
        max={1}
        step={0.05}
        value={att[k]}
        disabled={!armed}
        onChange={(e) => setAtt((a) => ({ ...a, [k]: Number(e.target.value) }))}
        onPointerUp={() => setAtt((a) => ({ ...a, [k]: 0 }))}
      />
    </label>
  );

  return (
    <div className="row" style={{ alignItems: "center" }}>
      <div style={{ flex: "0 0 160px" }}>
        <PushButton
          label={armed ? "FBW ARMED — DISARM" : "ARM FLY-BY-WIRE"}
          lit={armed}
          tone="red"
          face={armed ? "red" : undefined}
          disabled={!enabled}
          onPress={() => setArmed((a) => !a)}
        />
      </div>
      {axis("p", "PITCH (W/S)")}
      {axis("y", "YAW (A/D)")}
      {axis("r", "ROLL (Q/E)")}
      <p className="dim" style={{ flex: "0 0 220px", margin: 0, fontSize: 11 }}>
        OVERRIDES PILOT INPUT WHILE ARMED. SLIDERS SPRING TO CENTER ON RELEASE. RELEASED ON DISARM / TAB CLOSE.
      </p>
    </div>
  );
}
