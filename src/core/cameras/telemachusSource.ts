import { DEFAULT_CAMERA, listCameras, snapshotUrl } from "../api/cameras";
import type { CameraListResult, CameraSource, FeedCamera } from "./types";

/** Telemachus camera snapshots (`/telemachus/cameras/<name>`), active craft only, about one frame a second. */
export class TelemachusCameraSource implements CameraSource {
  readonly id = "telemachus" as const;
  readonly label = "TELEMACHUS";

  constructor(private readonly httpBase: string) {}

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
      cameras: r.cameras.map((c) => this.camera(c.name, c.type)),
      ok: r.fromServer,
      error: r.fromServer ? undefined : "CAMERA LIST NOT READABLE",
    };
  }

  /** The stock flight camera, which works even when the list can't be read. */
  fallback(): FeedCamera {
    return this.camera(DEFAULT_CAMERA, "FlightCamera");
  }
}
