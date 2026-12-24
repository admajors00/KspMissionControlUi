import { type CameraControls, type CameraListResult, type CameraSource, type CameraZoom, type FeedCamera, type RouteMemory, newRoute } from "./types";

/**
 * JRTI (Just Read The Instructions) — Hullcam VDS feeds as MJPEG video from KSP, on its own port (8080 by
 * default). API: GET /api/v1/cameras, MJPEG at /api/v1/camera/<id>/stream, settings at
 * /api/v1/camera/<id>/settings (GET, POST {"fov": n}).
 *
 * Video plays straight from JRTI in an <img> tag, from any page. JRTI only lets pages served from localhost
 * read its JSON and change settings, so from other devices those calls go through the dev server's relay
 * (/__jrti/..., see server/http/jrtiRelay.ts), like Telemachus's camera list.
 */

export interface JrtiEndpoint {
  /** host:port of JRTI, e.g. "192.168.1.20:8080". */
  hostPort: string;
  /** Base URL to use instead of http://hostPort (the game gateway, e.g. https://host/__game/jrti). */
  base?: string;
}

interface JrtiCameraJson {
  id: number;
  name: string;
  streaming?: boolean;
  videoUrl?: string;
  previewUrl?: string;
  snapshotUrl?: string;
  canPan?: boolean;
}

interface JrtiSettingsJson {
  fov?: number;
  fovMin?: number;
  fovMax?: number;
}

type Route = "direct" | "relay";

export class JrtiCameraSource implements CameraSource {
  readonly id = "jrti" as const;
  readonly label = "JRTI";

  constructor(
    private readonly ep: JrtiEndpoint,
    private readonly fetcher: typeof fetch = (...a) => fetch(...a),
    private readonly pageOrigin: string | null = typeof location !== "undefined" && /^https?:$/.test(location.protocol) ? location.origin : null,
    /** Which route last worked: once the relay is needed, try it first (and stop logging CORS errors). */
    private readonly route: RouteMemory = newRoute(),
  ) {}

  get base(): string {
    return this.ep.base ?? `http://${this.ep.hostPort}`;
  }

  /** Absolute URL for a JRTI path (it reports paths like "/api/v1/camera/10/stream"). */
  url(path: string): string {
    return path.startsWith("http") ? path : `${this.base}${path.startsWith("/") ? "" : "/"}${path}`;
  }

  private relayUrl(path: string): string | null {
    return this.pageOrigin ? `${this.pageOrigin}/__jrti${path}${path.includes("?") ? "&" : "?"}hp=${encodeURIComponent(this.ep.hostPort)}` : null;
  }

  /** JSON request: direct when JRTI lets this page read it, else through the dev-server relay. */
  async request<T>(path: string, init?: RequestInit): Promise<T | null> {
    const order: Route[] = this.route.last === "relay" ? ["relay", "direct"] : ["direct", "relay"];
    for (const r of order) {
      const url = r === "direct" ? this.url(path) : this.relayUrl(path);
      if (!url) continue;
      try {
        const res = await this.fetcher(url, { cache: "no-store", ...init, headers: { ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers } });
        if (!res.ok) {
          if (res.status === 404 && r === "direct") return null; // JRTI answered: the thing isn't there
          continue;
        }
        this.route.last = r;
        return (await res.json()) as T;
      } catch {
        // CORS-blocked, unreachable or aborted: try the other route
        if (init?.signal?.aborted) return null;
      }
    }
    return null;
  }

  camera(c: JrtiCameraJson): FeedCamera {
    const id = c.id;
    const video = this.url(c.videoUrl ?? `/api/v1/camera/${id}/stream`);
    const preview = this.url(c.previewUrl ?? `/api/v1/camera/${id}/preview`);
    const snap = this.url(c.snapshotUrl ?? `/api/v1/camera/${id}/snapshot`);
    return {
      key: `jrti:${id}`,
      source: "jrti",
      name: c.name || `CAM ${id}`,
      type: c.canPan ? "JRTI MJPEG · PAN" : "JRTI MJPEG",
      kind: "stream",
      streamUrl: video,
      previewUrl: preview,
      snapshotUrl: (bust) => (bust === undefined ? snap : `${snap}?t=${bust}`),
      activeCraftOnly: false,
      controls: this.controls(id),
    };
  }

  private controls(id: number): CameraControls {
    const zoom = (s: JrtiSettingsJson | null): CameraZoom | null =>
      s && typeof s.fov === "number" ? { fov: s.fov, min: s.fovMin ?? 5, max: s.fovMax ?? 120 } : null;
    return {
      getZoom: async () => zoom(await this.request<JrtiSettingsJson>(`/api/v1/camera/${id}/settings`)),
      setFov: async (fov) =>
        zoom(await this.request<JrtiSettingsJson>(`/api/v1/camera/${id}/settings`, { method: "POST", body: JSON.stringify({ fov }) })),
    };
  }

  async list(signal?: AbortSignal): Promise<CameraListResult> {
    const list = await this.request<JrtiCameraJson[]>("/api/v1/cameras", { signal });
    if (!Array.isArray(list)) return { cameras: [], ok: false, error: `JRTI NOT REACHABLE AT ${this.ep.hostPort}` };
    return { cameras: list.filter((c) => c && typeof c.id === "number").map((c) => this.camera(c)), ok: true };
  }
}
