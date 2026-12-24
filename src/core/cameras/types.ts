/**
 * Camera feeds from any source, as the camera monitors see them.
 *
 * Each source (Telemachus snapshots, JRTI MJPEG streams, …) is a CameraSource that lists its cameras as
 * FeedCameras. The monitors only know this interface, so adding a source is a new class, not an edit
 * (open/closed), and a monitor plays any feed the same way whatever produced it (Liskov).
 */

export type CameraSourceId = "telemachus" | "jrti";

export interface FeedCamera {
  /** Unique across sources: "<source>:<id>", e.g. "telemachus:RPMCamera-ExtCam1" or "jrti:10". */
  key: string;
  source: CameraSourceId;
  /** Name as the source reports it. */
  name: string;
  /** Short kind/detail for tooltips ("RasterPropMonitor", "MJPEG", "manual"). */
  type: string;
  /**
   * "stream": a continuous MJPEG URL an <img> plays by itself (JRTI).
   * "snapshot": one JPEG per request; the monitor polls it (Telemachus).
   */
  kind: "stream" | "snapshot";
  /** One JPEG; `bust` defeats caches when polling. */
  snapshotUrl(bust?: number): string;
  /** MJPEG stream at full size (kind "stream"). */
  streamUrl?: string;
  /** MJPEG stream at preview size (kind "stream"). */
  previewUrl?: string;
  /** Only shows KSP's active craft (Telemachus). JRTI streams cameras on every loaded craft. */
  activeCraftOnly: boolean;
  /** Added by hand, not reported by the source. */
  manual?: boolean;
  /** Source-specific camera controls, when the source has them (JRTI: zoom). */
  controls?: CameraControls;
}

export interface CameraZoom {
  fov: number;
  min: number;
  max: number;
}

/** Optional per-camera controls (interface segregation: snapshot sources simply don't provide them). */
export interface CameraControls {
  getZoom(): Promise<CameraZoom | null>;
  setFov(fov: number): Promise<CameraZoom | null>;
}

export interface CameraListResult {
  cameras: FeedCamera[];
  /** The source answered (false: unreachable, blocked, or not running). */
  ok: boolean;
  /** Why not, for the monitor's hint line. */
  error?: string;
}

/**
 * Which way a source last reached its game mod: straight, or through the dev server's relay when CORS blocks the page.
 * Kept by CameraService (sources are made afresh for each read), so once the relay is needed it's tried first and the
 * browser stops logging a CORS error every poll.
 */
export interface RouteMemory {
  last: "direct" | "relay";
}
export const newRoute = (): RouteMemory => ({ last: "direct" });

export interface CameraSource {
  readonly id: CameraSourceId;
  readonly label: string;
  list(signal?: AbortSignal): Promise<CameraListResult>;
}

/** Saved monitor selections from before sources existed were bare Telemachus camera names. */
export function normaliseKey(sel: string): string {
  return /^(telemachus|jrti):/.test(sel) ? sel : `telemachus:${sel}`;
}
