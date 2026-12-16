import { useStore } from "zustand";
import { useKeyboard, useNamedTelemetry, useNumbers, useService, useServices, useSession, useSignal } from "../../app/hooks";
import { CMD, K } from "../../core/api/keys";
import { asBool } from "../../core/api/protocol";
import { KRPC } from "../../core/links/ids";
import { Lamp, PushButton, SevenSeg } from "../../ui/components";
import { SystemToggle } from "../../widgets/SystemToggle";
import { driveControl } from "./DriveControl";
import { DriveMeter } from "./DriveMeter";
import { tripRecorder } from "./TripRecorder";

const KEYS: [string, string][][] = [
  [["", ""], ["W", "FWD"], ["", ""], ["", ""], ["C", "CRUISE"]],
  [["A", "LEFT"], ["S", "BACK"], ["D", "RIGHT"], ["", ""], ["B", "BRAKE"]],
];

/** Drive a rover like a car (needs kRPC): keys, pedals, cruise, motor limit and trip meter. */
export function DriveControlPanel() {
  const { canCommand } = useSignal();
  const { keyboard } = useServices();
  const drive = useService(driveControl);
  const trips = useService(tripRecorder);
  const krpc = useSession((s) => s.links[KRPC]);
  const krpcOk = krpc?.state === "open";
  const armed = useKeyboard((s) => s.armed && s.scheme === drive.id);
  const held = useKeyboard((s) => s.held);
  const gentle = useKeyboard((s) => s.fine);
  const { output: out, limit, cruise, pad, brakeHeld } = useStore(drive.store);
  const trip = useStore(trips.store, (s) => s.trip);
  const { wt, ws } = useNumbers({ wt: K.wheelThrottle, ws: K.wheelSteer });
  const { sas, brakes, situation } = useNamedTelemetry({ sas: K.sasValue, brakes: K.brakeValue, situation: K.situation });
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
        onChange={(e) => drive.setPad({ [axis]: Number(e.target.value) })}
        onPointerUp={() => drive.setPad({ [axis]: 0 })}
        onKeyUp={() => drive.setPad({ [axis]: 0 })}
        aria-label={axis === "throttle" ? "Throttle pedal (springs back)" : "Steering wheel (springs back; right is right)"}
        style={axis === "steer" ? { direction: "rtl" } : undefined}
      />
    </label>
  );

  return (
    <div className="drive">
      {!krpcOk && (
        <div className="screen amber drive-notice">
          {krpc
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
            onPress={() => (armed ? keyboard.disarm() : keyboard.arm(drive.id))}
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
                    className={`key ${(armed && held.includes(k.toLowerCase())) || (k === "B" && brakeHeld) || (k === "C" && cruise.on) ? "down" : ""} ${armed ? "" : "safe"}`}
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
          <DriveMeter label="WHEEL THROTTLE" value={out.throttle} actual={wt} left="REV" right="FWD" centre />
          <DriveMeter label="STEERING" value={-out.steer} actual={ws !== undefined ? -ws : undefined} left="L" right="R" centre />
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
            <input type="range" min={0.1} max={1} step={0.05} value={limit} onChange={(e) => drive.setLimit(Number(e.target.value))} />
          </label>
        </div>
        <div className="panel-body" style={{ flex: "2 1 300px" }}>
          <div className="row" style={{ alignItems: "center" }}>
            <SevenSeg label="CRUISE SET" value={cruise.target.toFixed(0)} unit="m/s" tone={cruise.on ? "amber" : "green"} />
            <div className="btn-grid" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
              <PushButton label="−" onPress={() => drive.setCruise(cruise.on, cruise.target - 1)} />
              <PushButton label={cruise.on ? "OFF" : "SET"} lit={cruise.on} tone="amber" disabled={!armed} onPress={() => drive.setCruise(!cruise.on)} />
              <PushButton label="+" onPress={() => drive.setCruise(cruise.on, cruise.target + 1)} />
            </div>
          </div>
        </div>
        <div className="panel-body" style={{ flex: "1.4 1 220px" }}>
          <div className="row" style={{ alignItems: "center" }}>
            <SevenSeg label="TRIP" value={trip >= 10000 ? (trip / 1000).toFixed(1) : trip.toFixed(0)} unit={trip >= 10000 ? "km" : "m"} tone="green" />
            <PushButton label="RESET" onPress={() => trips.reset()} title="Reset the trip meter and the track" />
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
