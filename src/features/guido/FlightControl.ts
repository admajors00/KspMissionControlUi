import { createStore } from "zustand/vanilla";
import { defineService } from "../../app/services";
import { CMD } from "../../core/api/keys";
import { action } from "../../core/api/protocol";
import type { CommandSink } from "../../core/links/types";
import type { CommandService } from "../../core/services/CommandService";
import type { ControlScheme, HeldKeys } from "../../core/services/KeyboardControl";
import { type Axes, AXES, isZero, KEYMAP, keyTargets, stepToward, ZERO } from "./manual";

export interface FlightState {
  /** Fly-by-wire is currently overriding the pilot (only while there is input). */
  engaged: boolean;
  /** Mouse sliders in GUIDO, added to the keys. */
  sliders: Axes;
  /** What is being sent (after ramping and fine control). */
  output: Axes;
}

const fmt = (v: number) => (Math.abs(v) < 1e-3 ? "0" : v.toFixed(2));
const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
const NEUTRAL_STICK = action(CMD.setPYRXYZ, 0, 0, 0, 0, 0, 0);

/**
 * Flying from the keyboard and the GUIDO sliders, through fly-by-wire. It engages only while there is input, then
 * hands control back to KSP (and SAS).
 */
export class FlightControl implements ControlScheme {
  readonly id = "flight";
  readonly keys = new Set(Object.keys(KEYMAP));
  readonly armedText = "KEYBOARD FLIGHT CONTROL ARMED — WASD QE / IJKL HN";
  readonly store = createStore<FlightState>(() => ({ engaged: false, sliders: ZERO, output: ZERO }));

  constructor(
    private readonly session: CommandSink,
    private readonly commands: Pick<CommandService, "send">,
  ) {}

  status() {
    return this.store.getState().engaged ? "FBW" : "";
  }
  setSlider(axis: keyof Axes, v: number) {
    this.store.setState((s) => ({ sliders: { ...s.sliders, [axis]: v } }));
  }

  async tick({ held, fine }: HeldKeys) {
    const { sliders, output, engaged } = this.store.getState();
    const target = keyTargets(held, fine);
    for (const a of AXES) target[a] = clamp1(target[a] + sliders[a]);
    const out = stepToward(output, target);
    this.store.setState({ output: out });
    if (isZero(out)) return this.handBack();
    if (!engaged) {
      this.store.setState({ engaged: true });
      await this.commands.send(action(CMD.setFbW, 1));
    }
    // High-rate stick input bypasses the command log to keep it readable.
    void this.session.run(action(CMD.setPYRXYZ, ...AXES.map((a) => fmt(out[a]))));
  }

  async release() {
    this.store.setState({ sliders: ZERO });
    await this.handBack();
  }
  unload() {
    void this.session.run(NEUTRAL_STICK);
    void this.session.run(action(CMD.setFbW, 0));
  }

  /** Neutral stick, fly-by-wire off. Both go out before this first waits: the role may lose its command right after. */
  private async handBack() {
    const { engaged } = this.store.getState();
    this.store.setState({ output: ZERO, engaged: false });
    if (!engaged) return;
    await Promise.all([this.session.run(NEUTRAL_STICK), this.commands.send(action(CMD.setFbW, 0))]);
  }
}

export const flightControl = defineService((s) => new FlightControl(s.session, s.commands));
