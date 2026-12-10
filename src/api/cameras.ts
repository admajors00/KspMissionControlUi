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
 * List cameras. `/telemachus/cameras` sends no CORS header unless ALLOWED_ORIGINS includes this page's
 * origin, so cross-origin this often fails; fall back to the stock flight camera, whose snapshot still
 * loads through an <img> tag.
 */
export async function listCameras(httpBase: string, signal?: AbortSignal): Promise<CameraList> {
  const fallback: CameraList = {
    cameras: [{ name: DEFAULT_CAMERA, type: "FlightCamera", url: snapshotUrl(httpBase, DEFAULT_CAMERA) }],
    fromServer: false,
  };
  try {
    const res = await fetch(`${httpBase}/telemachus/cameras`, { signal });
    if (!res.ok) return fallback;
    const list = (await res.json()) as CameraInfo[];
    if (!Array.isArray(list) || list.length === 0) return fallback;
    return {
      cameras: list.filter((c) => c && typeof c.name === "string").map((c) => ({ ...c, type: c.type ?? "", url: snapshotUrl(httpBase, c.name) })),
      fromServer: true,
    };
  } catch {
    return fallback;
  }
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
