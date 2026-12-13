import { CMD, K, resource, resourceMax } from "../api/keys";
import { asBool, asNumber } from "../api/protocol";
import { useMC, useSignal, useTelemetry } from "../state/store";
import { useManual } from "../state/manual";
import { useControlScheme } from "../state/controlScheme";
import {
  BODY_RADIUS,
  armDrive,
  resetTrip,
  setCruise,
  setDriveLimit,
  setPad,
  toLocalMetres,
  useDrive,
} from "../state/drive";
import { AttitudeIndicator } from "../ui/attitude";
import { bankFromTelemachus, tiltLevel } from "../ui/attitudeMath";
import { CameraFeed } from "../ui/camera";
import { Lamp, Panel, PushButton, SevenSeg } from "../ui/components";
import { DataPanel } from "../ui/datapanel";
import { fmtNum } from "../ui/format";
import { StationGrid } from "../ui/layout";
import { SystemToggle } from "./common";

/**
 * ROVER — surface drive station. Drives wheeled craft like a car (wheel throttle and steering through kRPC),
 * with a car-style attitude indicator, a drive camera, surface navigation data, a breadcrumb track and cruise
 * control.
 */
export function RoverConsole() {
  const [pitch, roll, hdg] = useTelemetry([K.pitch, K.roll, K.heading] as const);
  const p = asNumber(pitch);
  const r = asNumber(roll);
  const bank = r !== undefined ? bankFromTelemachus(r) : undefined;
  const level = p !== undefined && bank !== undefined ? tiltLevel(p, bank) : "ok";
  return (
    <StationGrid station="rover">
      <Panel title="ATTITUDE — SLOPE / TILT" className="span-4">
        <div style={{ display: "grid", placeItems: "center" }}>
          <AttitudeIndicator pitch={p} roll={r} heading={asNumber(hdg)} size={270} />
        </div>
        <div className="row">
          <SevenSeg label="SLOPE" value={fmtNum(p, 0)} unit="°" tone={level === "warning" ? "red" : level === "caution" ? "amber" : "green"} />
          <SevenSeg
            label="TILT"
            value={bank === undefined ? "---" : Math.abs(bank).toFixed(0)}
            unit={bank === undefined || Math.abs(bank) < 0.5 ? "°" : bank > 0 ? "° R" : "° L"}
            tone={level === "warning" ? "red" : level === "caution" ? "amber" : "green"} />
          <SevenSeg label="HDG" value={fmtNum(asNumber(hdg), 0)} unit="°" tone="green" />
        </div>
      </Panel>

      <Panel title="DRIVE CAMERA" className="span-5">
        <CameraFeed id="rover" />
      </Panel>

      <DataPanel
        id="SURFACE NAV"
        title="SURFACE NAV"
        span={3}
        fields={[
          { key: K.surfaceSpeed, label: "GROUND SPEED", view: "big", format: "num1", unit: "m/s" },
          { key: K.verticalSpeed, label: "CLIMB", view: "row", format: "num1", unit: "m/s" },
          { key: K.radarAlt, label: "RADAR ALT", view: "row", format: "dist" },
          { key: K.altitude, label: "ELEVATION", view: "row", format: "dist" },
          { key: K.lat, key2: K.lon, label: "POSITION", view: "row", format: "latlon" },
          { key: K.biome, label: "BIOME", view: "row", format: "text" },
          { key: K.situation, label: "SITUATION", view: "row", format: "text" },
          { key: resource("ElectricCharge"), label: "EC", view: "gauge", format: "num0", max: resourceMax("ElectricCharge") },
          { key: K.surfaceSpeed, label: "SPEED", view: "chart", format: "num1", color: "#ffb000", height: 70 },
        ]}
      />

      <Panel title="DRIVE CONTROL — WHEELS" className="span-8" hazard>
        <DriveControl />
      </Panel>

      <Panel title="TRACK" className="span-4">
        <TrackPlot />
      </Panel>
    </StationGrid>
  );
}

const KEYS: [string, string][][] = [
  [["", ""], ["W", "FWD"], ["", ""], ["", ""], ["C", "CRUISE"]],
  [["A", "LEFT"], ["S", "BACK"], ["D", "RIGHT"], ["", ""], ["B", "BRAKE"]],
];

function Meter(props: { label: string; value: number; actual?: number; left: string; right: string; centre?: boolean }) {
  // centre: -1..1 from the middle; otherwise 0..1 from the left
  const pct = (v: number) => (props.centre ? 50 + v * 50 : Math.max(0, v) * 100);
  const bar = props.centre
    ? { left: `${Math.min(50, pct(props.value))}%`, width: `${Math.abs(props.value) * 50}%` }
    : { left: "0%", width: `${pct(props.value)}%` };
  return (
    <div className="drive-meter" aria-label={`${props.label} ${props.value.toFixed(2)}`}>
      <div className="drive-meter-head">
        <span>{props.label}</span>
        <b>{props.value >= 0 ? "+" : ""}{props.value.toFixed(2)}</b>
      </div>
      <div className="drive-meter-track">
        {props.centre && <div className="drive-meter-zero" />}
        <div className="drive-meter-bar" style={bar} />
        {props.actual !== undefined && <div className="drive-meter-actual" style={{ left: `${pct(props.actual)}%` }} title="Applied in KSP" />}
      </div>
      <div className="drive-meter-ends">
        <span>{props.left}</span>
        <span>{props.right}</span>
      </div>
    </div>
  );
}

function DriveControl() {
  const { canCommand } = useSignal();
  const krpcLink = useMC((s) => s.krpcLink);
  const krpcEnabled = useMC((s) => s.krpc.enabled);
  const keysArmed = useManual((s) => s.armed);
  const scheme = useControlScheme((s) => s.scheme);
  const armed = keysArmed && scheme === "drive";
  const held = useDrive((s) => s.held);
  const out = useDrive((s) => s.output);
  const limit = useDrive((s) => s.limit);
  const cruise = useDrive((s) => s.cruise);
  const pad = useDrive((s) => s.pad);
  const brakeHeld = useDrive((s) => s.brakeHeld);
  const trip = useDrive((s) => s.trip);
  const gentle = useDrive((s) => s.gentle);
  const [wt, ws, sas, brakes, situation] = useTelemetry([K.wheelThrottle, K.wheelSteer, K.sasValue, K.brakeValue, K.situation] as const);
  const krpcOk = krpcLink === "open";
  const onGround = /LANDED|SPLASHED|PRE-?LAUNCH/i.test(String(situation ?? ""));
  const brakesOn = asBool(brakes) === true;
  const sasOn = asBool(sas) === true;

  const pedal = (axis: "throttle" | "steer", label: string) => (
    <label className="field" style={{ flex: 1 }}>
      {label}
      <input
        type="range"
        min={-1}
        max={1}
        step={0.05}
        value={pad[axis]}
        disabled={!armed}
        onChange={(e) => setPad({ [axis]: Number(e.target.value) })}
        onPointerUp={() => setPad({ [axis]: 0 })}
        onKeyUp={() => setPad({ [axis]: 0 })}
        aria-label={axis === "throttle" ? "Throttle pedal (springs back)" : "Steering wheel (springs back; right is right)"}
        style={axis === "steer" ? { direction: "rtl" } : undefined}
      />
    </label>
  );

  return (
    <div className="drive">
      {!krpcOk && (
        <div className="screen amber drive-notice">
          {krpcEnabled
            ? "WAITING FOR KRPC — DRIVING NEEDS THE KRPC LINK (KRPC LAMP)."
            : "DRIVING NEEDS KRPC: TELEMACHUS CAN'T SET WHEEL THROTTLE OR STEERING (ITS FLY-BY-WIRE ONLY TURNS THE REACTION WHEELS). ENABLE KRPC IN LINK."}
        </div>
      )}
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div className="panel-body" style={{ flex: "0 0 190px" }}>
          <PushButton
            label={armed ? "DRIVE KEYS ARMED — SAFE" : "ARM DRIVE KEYS"}
            lit={armed}
            tone="red"
            face={armed ? "red" : undefined}
            disabled={!armed && (!canCommand || !krpcOk)}
            onPress={() => armDrive(!armed)}
            title="W/S throttle, A/D steer, B brake, C cruise, Caps Lock gentle. Esc safes."
          />
          <div className="annunciators" style={{ gridTemplateColumns: "1fr 1fr" }}>
            <Lamp label="KRPC" on={krpcOk} color="green" title="Wheel commands go through kRPC" />
            <Lamp label="GROUND" on={onGround} color="green" title="Landed or splashed" />
            <Lamp label="BRAKES" on={brakesOn || brakeHeld} color="red" title="Brakes set (W/S releases a parking brake)" />
            <Lamp label="CRUISE" on={cruise.on} color="amber" />
            <Lamp label="SAS" on={sasOn} color="amber" title="SAS resists steering: turn it off to drive" blink={sasOn && armed && Math.abs(out.steer) > 0.1} />
            <Lamp label="GENTLE" on={armed && gentle} color="amber" title="Caps Lock: half throttle and steering" />
          </div>
          <div className="row">
            <SystemToggle label="BRAKES" cmd={CMD.brake} stateKey={K.brakeValue} tone="red" />
            <SystemToggle label="LIGHTS" cmd={CMD.light} stateKey={K.lightValue} tone="amber" />
            <SystemToggle label="SAS" cmd={CMD.sas} stateKey={K.sasValue} />
          </div>
        </div>

        <div className="keypad" aria-label="Drive keys" style={{ flex: "0 0 auto" }}>
          {KEYS.map((row, i) => (
            <div className="keypad-row" key={i}>
              {row.map(([k, label], j) =>
                k ? (
                  <div
                    key={j}
                    className={`key ${held.includes(k.toLowerCase()) || (k === "B" && brakeHeld) || (k === "C" && cruise.on) ? "down" : ""} ${armed ? "" : "safe"}`}
                    title={label}
                  >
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

        <div className="panel-body" style={{ flex: "1 1 300px" }}>
          <Meter label="WHEEL THROTTLE" value={out.throttle} actual={asNumber(wt)} left="REV" right="FWD" centre />
          <Meter label="STEERING" value={-out.steer} actual={asNumber(ws) !== undefined ? -(asNumber(ws) as number) : undefined} left="L" right="R" centre />
          <div className="row">
            {pedal("throttle", "PEDAL")}
            {pedal("steer", "WHEEL")}
          </div>
        </div>
      </div>

      <div className="row drive-settings" style={{ alignItems: "stretch" }}>
        <div className="panel-body" style={{ flex: "1 1 160px" }}>
          <label className="field">
            MOTOR LIMIT {Math.round(limit * 100)}%
            <input type="range" min={0.1} max={1} step={0.05} value={limit} onChange={(e) => setDriveLimit(Number(e.target.value))} />
          </label>
        </div>
        <div className="panel-body" style={{ flex: "2 1 300px" }}>
          <div className="row" style={{ alignItems: "center" }}>
            <SevenSeg label="CRUISE SET" value={cruise.target.toFixed(0)} unit="m/s" tone={cruise.on ? "amber" : "green"} />
            <div className="btn-grid" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
              <PushButton label="−" onPress={() => setCruise(cruise.on, cruise.target - 1)} />
              <PushButton label={cruise.on ? "OFF" : "SET"} lit={cruise.on} tone="amber" disabled={!armed} onPress={() => setCruise(!cruise.on)} />
              <PushButton label="+" onPress={() => setCruise(cruise.on, cruise.target + 1)} />
            </div>
          </div>
        </div>
        <div className="panel-body" style={{ flex: "1.4 1 220px" }}>
          <div className="row" style={{ alignItems: "center" }}>
            <SevenSeg label="TRIP" value={trip >= 10000 ? (trip / 1000).toFixed(1) : trip.toFixed(0)} unit={trip >= 10000 ? "km" : "m"} tone="green" />
            <PushButton label="RESET" onPress={resetTrip} title="Reset the trip meter and the track" />
          </div>
        </div>
      </div>
      <p className="dim" style={{ margin: 0, fontSize: 11, lineHeight: 1.4 }}>
        ARMED: W/S THROTTLE · A/D STEER · B HOLD BRAKE · C CRUISE AT CURRENT SPEED · CAPS LOCK GENTLE · ESC SAFES. W/S RELEASE A SET PARKING
        BRAKE. TURN SAS OFF TO STEER. PITCH AND ROLL ARE THE CONTROL PART'S: SET "CONTROL FROM HERE" ON A PART FACING FORWARD.
      </p>
    </div>
  );
}

/** Breadcrumb trail since the trip reset, north up, with the craft's heading. */
function TrackPlot() {
  const track = useDrive((s) => s.track);
  const body = useDrive((s) => s.trackBody);
  const [hdg] = useTelemetry([K.heading] as const);
  const r = BODY_RADIUS[body ?? ""] ?? 600000;
  const W = 260;
  if (track.length === 0) return <div className="screen amber">NO POSITION YET — DRIVE TO DRAW A TRACK</div>;
  const origin = track[0];
  const pts = track.map((p) => toLocalMetres(origin, p, r));
  const last = pts[pts.length - 1];
  const extent = Math.max(50, ...pts.map(([e, n]) => Math.max(Math.abs(e - last[0]), Math.abs(n - last[1])))) * 1.15;
  const scale = W / 2 / extent;
  const xy = ([e, n]: [number, number]) => [(e - last[0]) * scale, -(n - last[1]) * scale] as const;
  const path = pts.map((p, i) => `${i ? "L" : "M"} ${xy(p)[0].toFixed(1)} ${xy(p)[1].toFixed(1)}`).join(" ");
  const bar = niceBar(extent * 0.5);
  const start = xy(pts[0]);
  const h = asNumber(hdg) ?? 0;
  return (
    <svg className="track" viewBox={`${-W / 2} ${-W / 2} ${W} ${W}`} width="100%" role="img" aria-label="Track since trip reset, north up">
      <line x1={0} x2={0} y1={-W / 2} y2={W / 2} className="track-grid" />
      <line y1={0} y2={0} x1={-W / 2} x2={W / 2} className="track-grid" />
      <path d={path} className="track-path" />
      <circle cx={start[0]} cy={start[1]} r={3.5} className="track-start" />
      <path d="M 0 -9 L 6 7 L 0 3 L -6 7 Z" transform={`rotate(${h})`} className="track-craft" />
      <text x={-W / 2 + 6} y={-W / 2 + 14} className="track-text">N ↑</text>
      <g transform={`translate(${-W / 2 + 8} ${W / 2 - 12})`}>
        <line x1={0} x2={bar * scale} y1={0} y2={0} className="track-scale" />
        <text x={0} y={-4} className="track-text">{bar >= 1000 ? `${bar / 1000} km` : `${bar} m`}</text>
      </g>
    </svg>
  );
}

function niceBar(max: number): number {
  const steps = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
  return [...steps].reverse().find((s) => s <= max) ?? 10;
}
