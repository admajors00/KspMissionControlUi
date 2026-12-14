import { useEffect } from "react";
import { create } from "zustand";
import { CMD } from "../api/keys";
import { action } from "../api/protocol";
import { isScheme, useControlScheme } from "./controlScheme";
import { addLog, getClient, send, useMC, useSignal } from "./store";
import { roleMayCommand } from "./permission";

/**
 * Manual flight control from the keyboard (and the GUIDO sliders), sent through Telemachus fly-by-wire.
 *
 * Keys match KSP's defaults:
 *   W/S pitch down/up · A/D yaw left/right · Q/E roll left/right
 *   I/K translate down/up · J/L translate left/right · H/N translate forward/back
 *   Caps Lock = fine control (25 % rotation authority), like KSP.
 *
 * Signs follow KSP's FlightCtrlState: pitch +up, yaw +right, roll +right, X +left, Y +up, Z +backward.
 * Telemachus applies translation as on/off (-1, 0, 1) per axis.
 */
export interface Axes {
  pitch: number;
  yaw: number;
  roll: number;
  x: number;
  y: number;
  z: number;
}

export const ZERO: Axes = { pitch: 0, yaw: 0, roll: 0, x: 0, y: 0, z: 0 };

/** Key → [axis, direction]. */
export const KEYMAP: Record<string, [keyof Axes, -1 | 1]> = {
  w: ["pitch", -1],
  s: ["pitch", 1],
  a: ["yaw", -1],
  d: ["yaw", 1],
  q: ["roll", -1],
  e: ["roll", 1],
  i: ["y", -1],
  k: ["y", 1],
  j: ["x", 1],
  l: ["x", -1],
  h: ["z", -1],
  n: ["z", 1],
};

const ROTATION: (keyof Axes)[] = ["pitch", "yaw", "roll"];
const FINE = 0.25;
/** Rotation input ramps toward the key target by this much per tick (KSP also eases key input). */
const RAMP = 0.34;
const TICK_MS = 100;

interface ManualState {
  armed: boolean;
  /** Fly-by-wire is currently overriding the pilot (only while there is input). */
  engaged: boolean;
  held: string[];
  fine: boolean;
  /** Mouse sliders in GUIDO, added to the keys. */
  sliders: Axes;
  /** What is being sent (after ramping and fine control). */
  output: Axes;
}

export const useManual = create<ManualState>(() => ({
  armed: false,
  engaged: false,
  held: [],
  fine: false,
  sliders: { ...ZERO },
  output: { ...ZERO },
}));

export function setArmed(armed: boolean) {
  const s = useManual.getState();
  if (armed && !roleMayCommand()) {
    addLog("sys", "KEYBOARD CONTROL REFUSED: THIS ROLE MAY NOT COMMAND");
    return;
  }
  if (s.armed === armed) return;
  useManual.setState({ armed, held: [], sliders: { ...ZERO } });
  const drive = useControlScheme.getState().scheme === "drive";
  addLog(
    "sys",
    armed
      ? drive
        ? "KEYBOARD DRIVE CONTROL ARMED — W/S THROTTLE · A/D STEER · B BRAKE · C CRUISE"
        : "KEYBOARD FLIGHT CONTROL ARMED — WASD QE / IJKL HN"
      : "KEYBOARD CONTROL SAFED",
  );
  if (!armed) void release();
}

export function setSlider(axis: keyof Axes, v: number) {
  useManual.setState((s) => ({ sliders: { ...s.sliders, [axis]: v } }));
}

/** Key targets from held keys: each axis is the sum of its pressed directions. */
export function keyTargets(held: string[], fine: boolean): Axes {
  const out = { ...ZERO };
  for (const k of held) {
    const m = KEYMAP[k];
    if (m) out[m[0]] += m[1];
  }
  for (const a of Object.keys(out) as (keyof Axes)[]) {
    out[a] = Math.max(-1, Math.min(1, out[a]));
    if (fine && ROTATION.includes(a)) out[a] *= FINE;
  }
  return out;
}

/** One ramp step from the current output toward the target (translation is on/off, so it doesn't ramp). */
export function stepToward(cur: Axes, target: Axes): Axes {
  const out = { ...target };
  for (const a of ROTATION) {
    const d = target[a] - cur[a];
    out[a] = Math.abs(d) <= RAMP ? target[a] : cur[a] + Math.sign(d) * RAMP;
  }
  return out;
}

export const isZero = (a: Axes) => (Object.values(a) as number[]).every((v) => Math.abs(v) < 1e-3);

const fmt = (v: number) => (Math.abs(v) < 1e-3 ? "0" : v.toFixed(2));

async function release() {
  const s = useManual.getState();
  useManual.setState({ output: { ...ZERO } });
  if (!s.engaged) return;
  useManual.setState({ engaged: false });
  const c = getClient();
  await c?.run(action(CMD.setPYRXYZ, 0, 0, 0, 0, 0, 0));
  await send(action(CMD.setFbW, 0));
}

async function tick() {
  const s = useManual.getState();
  if (!s.armed) return;
  if (!isScheme("flight")) {
    // The keyboard is driving (state/drive.ts): stay out of the way, and hand attitude back to KSP.
    if (s.engaged || !isZero(s.output)) await release();
    return;
  }
  const keys = keyTargets(s.held, s.fine);
  const target = { ...keys };
  for (const a of Object.keys(target) as (keyof Axes)[]) target[a] = Math.max(-1, Math.min(1, keys[a] + s.sliders[a]));
  const out = stepToward(s.output, target);
  useManual.setState({ output: out });
  if (isZero(out)) {
    // Hands off: give control back to the pilot in KSP (and to SAS).
    if (s.engaged) await release();
    return;
  }
  const c = getClient();
  if (!c) return;
  if (!s.engaged) {
    useManual.setState({ engaged: true });
    await send(action(CMD.setFbW, 1));
  }
  // High-rate stick input bypasses the command log to keep it readable.
  void c.run(action(CMD.setPYRXYZ, fmt(out.pitch), fmt(out.yaw), fmt(out.roll), fmt(out.x), fmt(out.y), fmt(out.z)));
}

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable;
}

/**
 * Mount once (in App). While armed, captures the flight keys anywhere on the page, except while typing in a
 * field or with Ctrl/Alt/Meta held. Disarms on Escape, on loss of command uplink, and on page close.
 */
export function useKeyboardFlightControl() {
  const armed = useManual((s) => s.armed);
  const { canCommand } = useSignal();
  const link = useMC((s) => s.link);

  useEffect(() => {
    if (armed && !canCommand) setArmed(false);
  }, [armed, canCommand, link]);

  useEffect(() => {
    if (!armed) return;
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || isTyping(e.target)) return;
      if (e.key === "Escape") {
        setArmed(false);
        return;
      }
      if (!isScheme("flight")) return;
      const k = e.key.toLowerCase();
      if (!KEYMAP[k]) return;
      e.preventDefault();
      const s = useManual.getState();
      const fine = e.getModifierState?.("CapsLock") ?? false;
      if (!s.held.includes(k) || s.fine !== fine) useManual.setState({ held: s.held.includes(k) ? s.held : [...s.held, k], fine });
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const s = useManual.getState();
      const fine = e.getModifierState?.("CapsLock") ?? s.fine;
      if (s.held.includes(k) || s.fine !== fine) useManual.setState({ held: s.held.filter((x) => x !== k), fine });
    };
    // A key released while the window is in the background never sends keyup: drop everything on blur.
    const blur = () => useManual.setState({ held: [] });
    const unload = () => {
      getClient()?.run(action(CMD.setPYRXYZ, 0, 0, 0, 0, 0, 0));
      getClient()?.run(action(CMD.setFbW, 0));
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    window.addEventListener("beforeunload", unload);
    const timer = setInterval(() => void tick(), TICK_MS);
    return () => {
      clearInterval(timer);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      window.removeEventListener("beforeunload", unload);
      useManual.setState({ held: [] });
      void release();
    };
  }, [armed]);
}
