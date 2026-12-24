import { createStore } from "zustand/vanilla";
import { defineService } from "../../app/services";
import { CMD, K } from "../../core/api/keys";
import { action, asBool, asNumber } from "../../core/api/protocol";
import type { KeyValueStore } from "../../core/lib/storage";
import { KRPC } from "../../core/links/ids";
import type { CommandSink } from "../../core/links/types";
import { linkState } from "../../core/services/GameSession";
import type { CommandLog } from "../../core/services/CommandLog";
import type { CommandService } from "../../core/services/CommandService";
import type { ControlScheme, HeldKeys } from "../../core/services/KeyboardControl";
import type { TelemetryCache } from "../../core/services/TelemetryCache";
import { cruiseThrottle, type DriveOutput, driveTargets, NEUTRAL, stepDrive } from "./drive";

const LIMIT_KEY = "mc.drive.limit";
const SETTLED = 1e-3;

export interface DriveState {
  /** Motor limit 0.1..1 (like KSP's wheel motor limiter, but for this station's inputs). */
  limit: number;
  cruise: { on: boolean; target: number };
  /** On-screen pedals and wheel, added to the keys. */
  pad: DriveOutput;
  /** What is being sent. */
  output: DriveOutput;
  /** Brakes held with B (restored on release). */
  brakeHeld: boolean;
}

const fmt = (v: number) => (Math.abs(v) < SETTLED ? "0" : v.toFixed(2));
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const same = (a: DriveOutput, b: DriveOutput) => Math.abs(a.throttle - b.throttle) < SETTLED && Math.abs(a.steer - b.steer) < SETTLED;

/** Driving with the keyboard and the ROVER station's pedals: wheel inputs, brakes and cruise control. */
export class DriveControl implements ControlScheme {
  readonly id = "drive";
  readonly keys = new Set(["w", "s", "a", "d", "b", "c"]);
  readonly armedText = "KEYBOARD DRIVE CONTROL ARMED — W/S THROTTLE · A/D STEER · B BRAKE · C CRUISE";
  readonly store;
  private lastSent: DriveOutput | null = null;

  constructor(
    private readonly session: CommandSink,
    private readonly commands: Pick<CommandService, "send">,
    private readonly telemetry: Pick<TelemetryCache, "value">,
    private readonly log: Pick<CommandLog, "add">,
    private readonly storage: KeyValueStore,
    /** Is the kRPC link open? Telemachus can't drive wheels, so the scheme needs it. */
    private readonly krpcOpen: () => boolean,
  ) {
    const saved = Number(storage.get(LIMIT_KEY));
    this.store = createStore<DriveState>(() => ({
      limit: saved >= 0.1 && saved <= 1 ? saved : 1,
      cruise: { on: false, target: 5 },
      pad: NEUTRAL,
      output: NEUTRAL,
      brakeHeld: false,
    }));
  }

  unavailable() {
    return this.krpcOpen() ? undefined : "DRIVING NEEDS THE KRPC LINK";
  }

  status() {
    const { cruise } = this.store.getState();
    return `DRIVE${cruise.on ? ` · CRUISE ${cruise.target.toFixed(0)}` : ""}`;
  }

  // ---------- the station's controls ----------

  setLimit(limit: number) {
    const v = clamp(limit, 0.1, 1);
    this.store.setState({ limit: v });
    this.storage.set(LIMIT_KEY, String(v));
  }
  setPad(p: Partial<DriveOutput>) {
    this.store.setState((s) => ({ pad: { ...s.pad, ...p } }));
  }
  /** Cruise on or off. Switching it on without a target holds the current speed. */
  setCruise(on: boolean, target?: number) {
    const { cruise } = this.store.getState();
    const t = clamp(target ?? (on ? Math.max(1, Math.round(this.speed())) : cruise.target), 0.5, 40);
    if (cruise.on === on && cruise.target === t) return;
    this.store.setState({ cruise: { on, target: t } });
    if (cruise.on !== on) this.log.add("sys", on ? `CRUISE ON — ${t.toFixed(0)} M/S` : "CRUISE OFF");
  }

  // ---------- keyboard ----------

  keyDown(k: string): boolean {
    const { cruise, brakeHeld } = this.store.getState();
    if (k === "c") {
      this.setCruise(!cruise.on);
      return true;
    }
    if (k === "b") {
      this.setCruise(false);
      this.store.setState({ brakeHeld: true });
      void this.commands.send(action(CMD.brake, true));
      return true;
    }
    if (k === "s") this.setCruise(false); // like a car: braking or reversing cancels cruise
    if ((k === "w" || k === "s") && !brakeHeld && asBool(this.telemetry.value(K.brakeValue)) === true) {
      this.log.add("sys", "PARKING BRAKE RELEASED FOR DRIVE");
      void this.commands.send(action(CMD.brake, false));
    }
    return false;
  }
  keyUp(k: string) {
    if (k === "b") this.releaseBrake();
  }
  blur() {
    this.releaseBrake();
  }

  async tick({ held, fine }: HeldKeys) {
    const { limit, pad, cruise, brakeHeld, output } = this.store.getState();
    const keys = driveTargets(held, fine, limit);
    const manual = keys.throttle + pad.throttle * limit;
    const cruising = cruise.on && Math.abs(manual) < SETTLED && !brakeHeld;
    const throttle = cruising ? cruiseThrottle(cruise.target, this.speed(), limit) : manual;
    const out = stepDrive(output, { throttle: clamp(throttle, -1, 1), steer: clamp(keys.steer + pad.steer, -1, 1) });
    this.store.setState({ output: out });
    await this.sendWheels(out);
  }

  async release() {
    this.store.setState({ output: NEUTRAL, pad: NEUTRAL });
    this.setCruise(false);
    this.releaseBrake();
    if (this.lastSent && !same(this.lastSent, NEUTRAL)) await this.sendWheels(NEUTRAL);
  }
  unload() {
    void this.session.run(action(CMD.setWheel, 0, 0));
  }

  // ---------- internals ----------

  private speed(): number {
    return asNumber(this.telemetry.value(K.surfaceSpeed)) ?? 0;
  }
  private releaseBrake() {
    if (!this.store.getState().brakeHeld) return;
    this.store.setState({ brakeHeld: false });
    void this.commands.send(action(CMD.brake, false));
  }
  private async sendWheels(o: DriveOutput) {
    if (this.lastSent && same(this.lastSent, o)) return;
    this.lastSent = o;
    const r = await this.session.run(action(CMD.setWheel, fmt(o.throttle), fmt(o.steer)));
    if (r.error) this.lastSent = null; // try again next tick (e.g. kRPC still connecting)
  }
}

export const driveControl = defineService((s) => new DriveControl(s.session, s.commands, s.telemetry, s.log, s.storage, () => linkState(s.session.store.getState(), KRPC) === "open"));
