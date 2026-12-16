import { useMemo, useState } from "react";
import { BODIES } from "../../shared/domain/bodies";
import { K } from "../api/keys";
import { TelemetryValue, asNumber } from "../api/protocol";
import { useTelemetry } from "../state/store";
import { NavMarker, Vec3, navMarkers } from "./navballMath";

export type SpeedMode = "AUTO" | "SRF" | "ORB";

const LS_MODE = "mc.navball.mode";

function vec(v: TelemetryValue | undefined): Vec3 | null {
  if (!Array.isArray(v) || v.length < 3) return null;
  const a = v.map(Number);
  return a.every(Number.isFinite) ? [a[0], a[1], a[2]] : null;
}

/**
 * Navball markers and speed readout from Telemachus's orbit vectors. AUTO behaves like KSP's navball: surface
 * mode on the ground and low in the atmosphere (below half the atmosphere height), orbit mode above.
 */
export function useNavMarkers(): {
  markers: NavMarker[];
  speed: { mode: string; value?: number };
  mode: SpeedMode;
  setMode: (m: SpeedMode) => void;
} {
  const [pos, vel, body, situation, alt, srfSpeed, obtSpeed] = useTelemetry([
    K.orbitPos,
    K.orbitVel,
    K.body,
    K.situation,
    K.altitude,
    K.surfaceSpeed,
    K.orbitalVelocity,
  ]);
  const [mode, setModeState] = useState<SpeedMode>(() => {
    try {
      const m = localStorage.getItem(LS_MODE);
      return m === "SRF" || m === "ORB" ? m : "AUTO";
    } catch {
      return "AUTO";
    }
  });
  const setMode = (m: SpeedMode) => {
    setModeState(m);
    try {
      localStorage.setItem(LS_MODE, m);
    } catch {
      /* ignore */
    }
  };
  const info = typeof body === "string" ? BODIES[body] : undefined;
  const sit = typeof situation === "string" ? situation.toUpperCase() : "";
  const a = asNumber(alt);
  const lowInAtmo = info?.atmo !== undefined && a !== undefined && a < info.atmo / 2;
  const auto: "SRF" | "ORB" = /PRE-?LAUNCH|LANDED|SPLASHED/.test(sit) || (/FLYING/.test(sit) && lowInAtmo) ? "SRF" : "ORB";
  const eff = mode === "AUTO" ? auto : mode;

  const p = vec(pos), v = vec(vel);
  const key = `${p?.map((x) => x.toFixed(0))}|${v?.map((x) => x.toFixed(2))}|${eff}|${info?.rotation}`;
  const markers = useMemo(() => (p && v ? navMarkers(p, v, eff, info?.rotation) : []), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    markers,
    speed: { mode: eff === "SRF" ? "SURFACE" : "ORBIT", value: asNumber(eff === "SRF" ? srfSpeed : obtSpeed) },
    mode,
    setMode,
  };
}
