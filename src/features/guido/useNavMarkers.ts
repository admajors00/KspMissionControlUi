import { useMemo, useState } from "react";
import { BODIES } from "../../../shared/domain/bodies";
import { useNamedTelemetry, useNumbers, useServices } from "../../app/hooks";
import { K } from "../../core/api/keys";
import type { TelemetryValue } from "../../core/api/protocol";
import { type NavMarker, navMarkers, type Vec3 } from "../../ui/navballMath";

export type SpeedMode = "AUTO" | "SRF" | "ORB";

const LS_MODE = "mc.navball.mode";

/** A telemetry value as a vector, or null when it isn't one. */
export function vec(v: TelemetryValue | undefined): Vec3 | null {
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
  const { storage } = useServices();
  const { pos, vel, body, situation } = useNamedTelemetry({ pos: K.orbitPos, vel: K.orbitVel, body: K.body, situation: K.situation });
  const { alt, srfSpeed, obtSpeed } = useNumbers({ alt: K.altitude, srfSpeed: K.surfaceSpeed, obtSpeed: K.orbitalVelocity });
  const [mode, setModeState] = useState<SpeedMode>(() => {
    const m = storage.get(LS_MODE);
    return m === "SRF" || m === "ORB" ? m : "AUTO";
  });
  const setMode = (m: SpeedMode) => {
    setModeState(m);
    storage.set(LS_MODE, m);
  };
  const info = typeof body === "string" ? BODIES[body] : undefined;
  const sit = typeof situation === "string" ? situation.toUpperCase() : "";
  const lowInAtmo = info?.atmo !== undefined && alt !== undefined && alt < info.atmo / 2;
  const auto: "SRF" | "ORB" = /PRE-?LAUNCH|LANDED|SPLASHED/.test(sit) || (/FLYING/.test(sit) && lowInAtmo) ? "SRF" : "ORB";
  const eff = mode === "AUTO" ? auto : mode;

  const p = vec(pos), v = vec(vel);
  const key = `${p?.map((x) => x.toFixed(0))}|${v?.map((x) => x.toFixed(2))}|${eff}|${info?.rotation}`;
  const markers = useMemo(() => (p && v ? navMarkers(p, v, eff, info?.rotation) : []), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    markers,
    speed: { mode: eff === "SRF" ? "SURFACE" : "ORBIT", value: eff === "SRF" ? srfSpeed : obtSpeed },
    mode,
    setMode,
  };
}
