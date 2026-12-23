import { DEFAULT_CAMERA, listCameras, snapshotUrl } from "../api/cameras";
import { type TelemetryValue, asBool } from "../api/protocol";
import type { CameraListResult, CameraSource, FeedCamera } from "./types";

/**
 * Camera types Telemachus lists whether or not it can draw them, with the `a.mods` flag of the mod that draws them.
 * "VesselView" needs the VesselView mod: without it Telemachus answers every snapshot with 503.
 */
const NEEDS_MOD: Record<string, string> = { VesselView: "vesselview" };

/** Is this mod flagged as installed in Telemachus's `a.mods` value? Unknown (no value yet) counts as not installed. */
export function modInstalled(mods: TelemetryValue | undefined, mod: string): boolean {
  return typeof mods === "object" && mods !== null && !Array.isArray(mods) && asBool(mods[mod]) === true;
}

/** Can Telemachus draw a camera of this type, given which mods are installed? */
export function cameraDrawable(type: string, installed: (mod: string) => boolean): boolean {
  const mod = NEEDS_MOD[type];
  return mod === undefined || installed(mod);
}

/** Telemachus camera snapshots (`/telemachus/cameras/<name>`), active craft only, about one frame a second. */
export class TelemachusCameraSource implements CameraSource {
  readonly id = "telemachus" as const;
  readonly label = "TELEMACHUS";

  constructor(
    private readonly httpBase: string,
    /** Which mods are installed (`a.mods`), to leave out cameras that need a missing one. */
    private readonly installed: (mod: string) => boolean = () => false,
  ) {}

  camera(name: string, type: string, manual = false): FeedCamera {
    const base = this.httpBase;
    return {
      key: `telemachus:${name}`,
      source: "telemachus",
      name,
      type,
      kind: "snapshot",
      snapshotUrl: (bust) => snapshotUrl(base, name, bust),
      activeCraftOnly: true,
      manual,
    };
  }

  async list(signal?: AbortSignal): Promise<CameraListResult> {
    const r = await listCameras(this.httpBase, signal);
    return {
      cameras: r.cameras.filter((c) => cameraDrawable(c.type, this.installed)).map((c) => this.camera(c.name, c.type)),
      ok: r.fromServer,
      error: r.fromServer ? undefined : "CAMERA LIST NOT READABLE",
    };
  }

  /** The stock flight camera, which works even when the list can't be read. */
  fallback(): FeedCamera {
    return this.camera(DEFAULT_CAMERA, "FlightCamera");
  }
}
