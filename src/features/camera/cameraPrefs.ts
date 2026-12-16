import { DEFAULT_CAMERA } from "../../core/api/cameras";
import { normaliseKey } from "../../core/cameras/types";

export const FPS_OPTIONS = [0.5, 1, 2, 4];

export interface CamPrefs {
  /** Camera key ("jrti:10", "telemachus:RPMCamera-ExtCam1"). */
  sel: string;
  /** Snapshot polling rate (Telemachus). */
  fps: number;
  /** MJPEG stream size (JRTI): full render size, or JRTI's smaller preview stream for slow links. */
  size: "full" | "preview";
  /** The operator picked this camera (otherwise the monitor may move to a better feed when one appears). */
  chosen: boolean;
}

/** One monitor's saved choices; a monitor nobody has set up starts on `fallback`. */
export function parsePrefs(raw: unknown, fallback = DEFAULT_CAMERA): CamPrefs {
  const v = raw as Partial<CamPrefs> | null | undefined;
  if (!v || typeof v.sel !== "string") return { sel: normaliseKey(fallback), fps: 1, size: "full", chosen: false };
  return { sel: normaliseKey(v.sel), fps: FPS_OPTIONS.includes(v.fps!) ? v.fps! : 1, size: v.size === "preview" ? "preview" : "full", chosen: v.chosen === true };
}

/** Button label: drop the prefixes Telemachus adds ("RPMCamera-ExtCam1" → "ExtCam1", "TelemachusFlightCamera" → "Flight"). */
export function shortName(n: string): string {
  const s = n.replace(/^RPMCamera-/i, "").replace(/^Telemachus/, "").replace(/Camera$/, "") || n;
  return s.length > 12 ? s.slice(0, 11) + "…" : s;
}
