export interface CameraInfo {
  name: string;
  type: string;
  url: string;
}

export const DEFAULT_CAMERA = "TelemachusFlightCamera";

export interface CameraList {
  cameras: CameraInfo[];
  /** False when the list endpoint couldn't be read (usually CORS) and only the fallback is returned. */
  fromServer: boolean;
}

/**
 * How the list was last read successfully. Cross-origin reads fail unless Telemachus's ALLOWED_ORIGINS includes
 * this page, so once the dev-server relay works we stick with it (and stop logging a CORS error every poll).
 */
let route: "direct" | "relay" = "direct";

async function fetchList(url: string, signal?: AbortSignal): Promise<CameraInfo[] | null> {
  try {
    const res = await fetch(url, { signal, cache: "no-store" });
    if (!res.ok) return null;
    const list = (await res.json()) as CameraInfo[];
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

/** Same-origin relay served by the Vite dev/preview server (see vite.config.ts). Absent on static hosting. */
function relayUrl(httpBase: string): string | null {
  if (typeof location === "undefined" || !/^https?:$/.test(location.protocol)) return null;
  const hp = httpBase.replace(/^\w+:\/\//, "");
  return `${location.origin}/__telemachus/cameras?hp=${encodeURIComponent(hp)}`;
}

/**
 * List cameras: directly from Telemachus, or through the dev-server relay when CORS blocks the direct read.
 * If neither works, fall back to the stock flight camera, whose snapshot still loads through an <img> tag.
 */
export async function listCameras(httpBase: string, signal?: AbortSignal): Promise<CameraList> {
  const fallback: CameraList = {
    cameras: [{ name: DEFAULT_CAMERA, type: "FlightCamera", url: snapshotUrl(httpBase, DEFAULT_CAMERA) }],
    fromServer: false,
  };
  const relay = relayUrl(httpBase);
  const routes = route === "relay" && relay ? (["relay", "direct"] as const) : (["direct", "relay"] as const);
  for (const r of routes) {
    const url = r === "direct" ? `${httpBase}/telemachus/cameras` : relay;
    if (!url) continue;
    const list = await fetchList(url, signal);
    if (list === null) continue;
    route = r;
    if (list.length === 0) return fallback;
    return {
      cameras: list.filter((c) => c && typeof c.name === "string").map((c) => ({ ...c, type: c.type ?? "", url: snapshotUrl(httpBase, c.name) })),
      fromServer: true,
    };
  }
  return fallback;
}

export function snapshotUrl(httpBase: string, name: string, bust?: number): string {
  const u = `${httpBase}/telemachus/cameras/${encodeURIComponent(name)}`;
  return bust === undefined ? u : `${u}?t=${bust}`;
}

/** Merge the server list with operator-added names (hull cams the list couldn't report), without duplicates. */
export function mergeCameras(server: CameraInfo[], custom: string[], httpBase: string): CameraInfo[] {
  const out = [...server];
  for (const name of custom) {
    if (!out.some((c) => c.name === name)) out.push({ name, type: "manual", url: snapshotUrl(httpBase, name) });
  }
  return out;
}

/** Next/previous camera name, wrapping around. */
export function cycleCamera(names: string[], current: string, step: number): string {
  if (!names.length) return current;
  const i = names.indexOf(current);
  const n = names.length;
  return names[(((i < 0 ? 0 : i + step) % n) + n) % n];
}
