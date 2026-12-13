import { useEffect } from "react";
import { create } from "zustand";
import { CMD, K } from "../api/keys";
import { action, asBool, asNumber } from "../api/protocol";
import { isScheme, setControlScheme, useControlScheme } from "./controlScheme";
import { setArmed, useManual } from "./manual";
import { addLog, getClient, send, useMC, useTelemetry } from "./store";

/**
 * Driving a rover like a car, from the keyboard and the ROVER station.
 *
 * KSP drives wheels with their own inputs, wheelThrottle (+1 forward) and wheelSteer (+1 left), not with
 * pitch and yaw. (Pitch and yaw only turn the reaction wheels, which is why fly-by-wire "drives" a rover by
 * spinning it in place.) Telemachus can't set wheel inputs, so these go through kRPC.
 *
 * Keys (while the keyboard is armed in drive mode):
 *   W/S forward/back · A/D steer left/right · B hold brakes · C cruise on/off at the current speed
 *   Caps Lock = gentle (half throttle and half steering).
 */
export interface DriveOutput {
  throttle: number;
  steer: number;
}

export const NEUTRAL: DriveOutput = { throttle: 0, steer: 0 };
const GENTLE = 0.5;
/** Per 100 ms tick. Throttle eases in; steering eases in and recentres a bit faster. */
const THROTTLE_RAMP = 0.2;
const STEER_RAMP = 0.25;
const STEER_CENTRE = 0.4;
const TICK_MS = 100;
export const DRIVE_KEYS = new Set(["w", "s", "a", "d", "b", "c"]);

/** Key targets from held keys. `limit` is the motor limit (0..1) set on the ROVER station. */
export function driveTargets(held: readonly string[], gentle: boolean, limit = 1): DriveOutput {
  let throttle = 0;
  let steer = 0;
  if (held.includes("w")) throttle += 1;
  if (held.includes("s")) throttle -= 1;
  if (held.includes("a")) steer += 1;
  if (held.includes("d")) steer -= 1;
  const g = gentle ? GENTLE : 1;
  return { throttle: throttle * g * clamp01(limit), steer: steer * g };
}

/** One ramp step from the current output toward the target. */
export function stepDrive(cur: DriveOutput, target: DriveOutput): DriveOutput {
  const toward = (c: number, t: number, rate: number) => (Math.abs(t - c) <= rate ? t : c + Math.sign(t - c) * rate);
  const centring = Math.abs(target.steer) < Math.abs(cur.steer) && Math.sign(target.steer) !== -Math.sign(cur.steer) ? STEER_CENTRE : STEER_RAMP;
  return { throttle: toward(cur.throttle, target.throttle, THROTTLE_RAMP), steer: toward(cur.steer, target.steer, centring) };
}

/**
 * Cruise control: wheel throttle that holds `target` m/s, from the current ground speed. Proportional with a
 * small feed-forward, limited to the motor limit; a little reverse torque is allowed for downhills.
 */
export function cruiseThrottle(target: number, speed: number, limit = 1): number {
  const err = target - speed;
  const ff = Math.min(0.35, target * 0.025);
  return Math.max(-0.3, Math.min(clamp01(limit), ff + err * 0.35));
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

interface DriveState {
  held: string[];
  gentle: boolean;
  /** Motor limit 0.1..1 (like KSP's wheel motor limiter, but for this station's inputs). */
  limit: number;
  cruise: { on: boolean; target: number };
  /** On-screen pedals and wheel, added to the keys. */
  pad: DriveOutput;
  /** What is being sent. */
  output: DriveOutput;
  /** Brakes held with B (restored on release). */
  brakeHeld: boolean;
  /** Odometer for this browser session, metres. */
  trip: number;
  /** Breadcrumb trail since the last trip reset: latitude/longitude in degrees, on `trackBody`. */
  track: [number, number][];
  trackBody: string | null;
}

const LS_LIMIT = "mc.drive.limit";
const loadLimit = () => {
  try {
    const v = Number(localStorage.getItem(LS_LIMIT));
    return v >= 0.1 && v <= 1 ? v : 1;
  } catch {
    return 1;
  }
};

export const useDrive = create<DriveState>(() => ({
  held: [],
  gentle: false,
  limit: typeof localStorage !== "undefined" ? loadLimit() : 1,
  cruise: { on: false, target: 5 },
  pad: { ...NEUTRAL },
  output: { ...NEUTRAL },
  brakeHeld: false,
  trip: 0,
  track: [],
  trackBody: null,
}));

export function setDriveLimit(limit: number) {
  const v = Math.max(0.1, Math.min(1, limit));
  useDrive.setState({ limit: v });
  try {
    localStorage.setItem(LS_LIMIT, String(v));
  } catch {
    // storage unavailable: keep it for this session
  }
}
export function setPad(p: Partial<DriveOutput>) {
  useDrive.setState((s) => ({ pad: { ...s.pad, ...p } }));
}
export function resetTrip() {
  useDrive.setState({ trip: 0, track: [], trackBody: null });
}

/** Mean radius (m) of the stock bodies, for turning latitude/longitude into metres on the track plot. */
export const BODY_RADIUS: Record<string, number> = {
  Kerbin: 600000, Mun: 200000, Minmus: 60000, Moho: 250000, Eve: 700000, Gilly: 13000, Duna: 320000, Ike: 130000,
  Dres: 138000, Jool: 6000000, Laythe: 500000, Vall: 300000, Tylo: 600000, Bop: 65000, Pol: 44000, Eeloo: 210000,
};

/** Metres east/north of `origin` (lat, lon in degrees) on a body of radius `r`. */
export function toLocalMetres(origin: [number, number], p: [number, number], r: number): [number, number] {
  const rad = Math.PI / 180;
  let dLon = p[1] - origin[1];
  dLon = ((dLon + 540) % 360) - 180;
  return [dLon * rad * r * Math.cos(origin[0] * rad), (p[0] - origin[0]) * rad * r];
}
const TRACK_MAX = 3000;

const value = (k: string) => useMC.getState().values[k];
const groundSpeed = () => asNumber(value(K.surfaceSpeed)) ?? 0;

export function setCruise(on: boolean, target?: number) {
  const s = useDrive.getState();
  const t = Math.max(0.5, Math.min(40, target ?? (on ? Math.max(1, Math.round(groundSpeed())) : s.cruise.target)));
  if (s.cruise.on === on && s.cruise.target === t) return;
  useDrive.setState({ cruise: { on, target: t } });
  if (s.cruise.on !== on) addLog("sys", on ? `CRUISE ON — ${t.toFixed(0)} M/S` : "CRUISE OFF");
}

/** Arm the keyboard for driving (from the ROVER station). */
export function armDrive(on: boolean) {
  if (on) {
    setControlScheme("drive");
    setArmed(true);
  } else {
    setArmed(false);
  }
}

const fmt = (v: number) => (Math.abs(v) < 1e-3 ? "0" : v.toFixed(2));
let lastSent: DriveOutput | null = null;

async function sendWheels(o: DriveOutput) {
  if (lastSent && Math.abs(lastSent.throttle - o.throttle) < 1e-3 && Math.abs(lastSent.steer - o.steer) < 1e-3) return;
  lastSent = { ...o };
  const r = await getClient()?.run(action(CMD.setWheel, fmt(o.throttle), fmt(o.steer)));
  if (r?.error) lastSent = null; // try again next tick (e.g. kRPC still connecting)
}

/** Neutral wheels and cruise off; called when disarming, switching scheme or leaving the page. */
export async function releaseDrive() {
  const s = useDrive.getState();
  useDrive.setState({ output: { ...NEUTRAL }, held: [], pad: { ...NEUTRAL } });
  setCruise(false);
  if (s.brakeHeld) {
    useDrive.setState({ brakeHeld: false });
    void send(action(CMD.brake, false));
  }
  if (lastSent && (lastSent.throttle !== 0 || lastSent.steer !== 0)) {
    lastSent = null;
    await sendWheels(NEUTRAL);
  }
}

async function tick() {
  const s = useDrive.getState();
  const speed = groundSpeed();

  const keys = driveTargets(s.held, s.gentle, s.limit);
  const manualThrottle = keys.throttle + s.pad.throttle * s.limit;
  let throttle = manualThrottle;
  if (s.cruise.on && Math.abs(manualThrottle) < 1e-3 && !s.brakeHeld) throttle = cruiseThrottle(s.cruise.target, speed, s.limit);
  const target = { throttle: Math.max(-1, Math.min(1, throttle)), steer: Math.max(-1, Math.min(1, keys.steer + s.pad.steer)) };
  const out = stepDrive(s.output, target);
  useDrive.setState({ output: out });
  await sendWheels(out);
}

/**
 * Trip odometer and breadcrumb trail: integrates ground speed and records positions while mounted (in App, so
 * it keeps counting on any station). Only counts on the ground, so a rocket ride doesn't add kilometres.
 */
export function useTripOdometer() {
  useTelemetry([K.surfaceSpeed, K.situation, K.lat, K.lon, K.body] as const);
  useEffect(() => {
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(1, (now - last) / 1000);
      last = now;
      const sit = String(value(K.situation) ?? "").toUpperCase();
      if (!/LANDED|SPLASHED/.test(sit)) return;
      const v = groundSpeed();
      if (v > 0.05) useDrive.setState((s) => ({ trip: s.trip + v * dt }));
      const lat = asNumber(value(K.lat));
      const lon = asNumber(value(K.lon));
      const body = typeof value(K.body) === "string" ? (value(K.body) as string) : null;
      if (lat === undefined || lon === undefined) return;
      const s = useDrive.getState();
      if (s.trackBody !== body) {
        useDrive.setState({ track: [[lat, lon]], trackBody: body });
        return;
      }
      const lastP = s.track[s.track.length - 1];
      const r = BODY_RADIUS[body ?? ""] ?? 600000;
      const [de, dn] = lastP ? toLocalMetres(lastP, [lat, lon], r) : [Infinity, 0];
      if (Math.hypot(de, dn) < 2) return;
      // A jump of more than 2 km between samples is a craft switch or a quickload: start a new trail.
      if (Math.hypot(de, dn) > 2000) useDrive.setState({ track: [[lat, lon]] });
      else useDrive.setState({ track: [...s.track.slice(-TRACK_MAX + 1), [lat, lon]] });
    }, 250);
    return () => clearInterval(timer);
  }, []);
}

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable;
}

/**
 * Mount once (in App). While the keyboard is armed in drive mode, captures W/S/A/D/B/C anywhere on the page
 * (not while typing in a field), and sends wheel inputs ten times a second when they change.
 */
export function useKeyboardDriveControl() {
  const armed = useManual((s) => s.armed);
  const scheme = useControlScheme((s) => s.scheme);
  const active = armed && scheme === "drive";

  useEffect(() => {
    if (!active) {
      void releaseDrive();
      return;
    }
    const down = (e: KeyboardEvent) => {
      if (!isScheme("drive") || e.ctrlKey || e.altKey || e.metaKey || isTyping(e.target)) return;
      const k = e.key.toLowerCase();
      if (!DRIVE_KEYS.has(k)) return;
      e.preventDefault();
      if (e.repeat) return;
      const s = useDrive.getState();
      const gentle = e.getModifierState?.("CapsLock") ?? false;
      if (k === "c") {
        setCruise(!s.cruise.on);
        return;
      }
      if (k === "b") {
        if (s.cruise.on) setCruise(false);
        useDrive.setState({ brakeHeld: true });
        void send(action(CMD.brake, true));
        return;
      }
      if (k === "s" && s.cruise.on) setCruise(false); // like a car: braking or reversing cancels cruise
      if ((k === "w" || k === "s") && asBool(value(K.brakeValue)) === true && !s.brakeHeld) {
        addLog("sys", "PARKING BRAKE RELEASED FOR DRIVE");
        void send(action(CMD.brake, false));
      }
      if (!s.held.includes(k) || s.gentle !== gentle) useDrive.setState({ held: s.held.includes(k) ? s.held : [...s.held, k], gentle });
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const s = useDrive.getState();
      if (k === "b" && s.brakeHeld) {
        useDrive.setState({ brakeHeld: false });
        void send(action(CMD.brake, false));
      }
      const gentle = e.getModifierState?.("CapsLock") ?? s.gentle;
      if (s.held.includes(k) || s.gentle !== gentle) useDrive.setState({ held: s.held.filter((x) => x !== k), gentle });
    };
    // Keys released while the window is in the background never send keyup: let go of everything.
    const blur = () => {
      useDrive.setState({ held: [] });
      if (useDrive.getState().brakeHeld) {
        useDrive.setState({ brakeHeld: false });
        void send(action(CMD.brake, false));
      }
    };
    const unload = () => void getClient()?.run(action(CMD.setWheel, 0, 0));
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
      void releaseDrive();
    };
  }, [active]);
}
