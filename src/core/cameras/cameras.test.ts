import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeFeeds, jrtiHostPort, DEFAULT_JRTI } from "../services/CameraService";
import { JrtiCameraSource } from "./jrtiSource";
import { TelemachusCameraSource } from "./telemachusSource";
import { newRoute, normaliseKey } from "./types";

const LIST = [{ id: 10, name: "Rover.NavCam", videoUrl: "/api/v1/camera/10/stream", previewUrl: "/api/v1/camera/10/preview", snapshotUrl: "/api/v1/camera/10/snapshot", canPan: false }];

/** A fetch that answers from a table of URL → response (or throws, like a CORS block). */
function fakeFetch(table: Record<string, () => Response>) {
  const calls: string[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    calls.push(`${init?.method ?? "GET"} ${u}`);
    const hit = table[u];
    if (!hit) throw new TypeError("Failed to fetch");
    return hit();
  }) as typeof fetch;
  return { f, calls };
}
const ok = (v: unknown) => () => new Response(JSON.stringify(v), { status: 200, headers: { "Content-Type": "application/json" } });

describe("JRTI camera source", () => {
  it("lists cameras as MJPEG feeds with absolute URLs on the JRTI host", async () => {
    const { f } = fakeFetch({ "http://ksp:8080/api/v1/cameras": ok(LIST) });
    const r = await new JrtiCameraSource({ hostPort: "ksp:8080" }, f, "http://localhost:5173").list();
    expect(r.ok).toBe(true);
    const c = r.cameras[0];
    expect(c).toMatchObject({ key: "jrti:10", source: "jrti", kind: "stream", activeCraftOnly: false });
    expect(c.streamUrl).toBe("http://ksp:8080/api/v1/camera/10/stream");
    expect(c.previewUrl).toBe("http://ksp:8080/api/v1/camera/10/preview");
    expect(c.snapshotUrl(5)).toBe("http://ksp:8080/api/v1/camera/10/snapshot?t=5");
  });

  it("remembers the route for the next source made with the same memory (the service makes one per read)", async () => {
    const relay = "http://192.168.1.5:5173/__jrti/api/v1/cameras?hp=ksp%3A8080";
    const { f, calls } = fakeFetch({ [relay]: ok(LIST) });
    const route = newRoute();
    await new JrtiCameraSource({ hostPort: "ksp:8080" }, f, "http://192.168.1.5:5173", route).list();
    calls.length = 0;
    await new JrtiCameraSource({ hostPort: "ksp:8080" }, f, "http://192.168.1.5:5173", route).list();
    expect(calls).toEqual([`GET ${relay}`]);
  });

  it("falls back to the dev-server relay when JRTI won't let this page read it, and keeps using it", async () => {
    const relay = "http://192.168.1.5:5173/__jrti/api/v1/cameras?hp=ksp%3A8080";
    const { f, calls } = fakeFetch({ [relay]: ok(LIST) });
    const src = new JrtiCameraSource({ hostPort: "ksp:8080" }, f, "http://192.168.1.5:5173");
    expect((await src.list()).cameras).toHaveLength(1);
    expect(calls).toEqual(["GET http://ksp:8080/api/v1/cameras", `GET ${relay}`]);
    calls.length = 0;
    await src.list();
    expect(calls).toEqual([`GET ${relay}`]);
  });

  it("reports JRTI as unreachable when neither route answers", async () => {
    const { f } = fakeFetch({});
    const r = await new JrtiCameraSource({ hostPort: "ksp:8080" }, f, "http://localhost:5173").list();
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/NOT REACHABLE/);
  });

  it("zooms by posting a field of view to the camera's settings", async () => {
    const settings = "http://ksp:8080/api/v1/camera/10/settings";
    const { f, calls } = fakeFetch({ "http://ksp:8080/api/v1/cameras": ok(LIST), [settings]: ok({ fov: 40, fovMin: 10, fovMax: 90 }) });
    const cam = (await new JrtiCameraSource({ hostPort: "ksp:8080" }, f, null).list()).cameras[0];
    expect(await cam.controls!.setFov(40)).toEqual({ fov: 40, min: 10, max: 90 });
    expect(calls.at(-1)).toBe(`POST ${settings}`);
  });
});

describe("camera list", () => {
  const tm = new TelemachusCameraSource("http://ksp:8085");
  it("puts JRTI video first, then Telemachus, then hand-added names without duplicates", () => {
    const jrti = { cameras: [{ ...tm.camera("x", "y"), key: "jrti:10", source: "jrti" as const, name: "Rover.NavCam", kind: "stream" as const }], ok: true };
    const telemachus = { cameras: [tm.camera("TelemachusFlightCamera", "FlightCamera"), tm.camera("RPMCamera-ExtCam1", "RasterPropMonitor")], ok: true };
    const keys = mergeFeeds({ jrti, telemachus }, ["RPMCamera-ExtCam1", "RPMCamera-ExtCam9"], tm).map((c) => c.key);
    expect(keys).toEqual(["jrti:10", "telemachus:TelemachusFlightCamera", "telemachus:RPMCamera-ExtCam1", "telemachus:RPMCamera-ExtCam9"]);
  });
  afterEach(() => vi.unstubAllGlobals());
  const TM_LIST = [
    { name: "TelemachusFlightCamera", type: "FlightCamera" },
    { name: "vesselview", type: "VesselView" },
  ];
  it("hides Telemachus's VesselView camera unless a.mods says VesselView is installed", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(TM_LIST), { status: 200 }));
    expect((await tm.list()).cameras.map((c) => c.key)).toEqual(["telemachus:TelemachusFlightCamera"]);
    const withMod = new TelemachusCameraSource("http://ksp:8085", (mod) => mod === "vesselview");
    expect((await withMod.list()).cameras.map((c) => c.key)).toEqual(["telemachus:TelemachusFlightCamera", "telemachus:vesselview"]);
  });
  it("offers Telemachus's flight camera when its list can't be read", () => {
    expect(mergeFeeds({}, [], tm).map((c) => c.key)).toEqual(["telemachus:TelemachusFlightCamera"]);
  });
  it("reads old saved selections as Telemachus camera names", () => {
    expect(normaliseKey("RPMCamera-ExtCam1")).toBe("telemachus:RPMCamera-ExtCam1");
    expect(normaliseKey("jrti:10")).toBe("jrti:10");
  });
  it("defaults JRTI to the Telemachus host on port 8080", () => {
    expect(jrtiHostPort(DEFAULT_JRTI, "192.168.1.20:8085")).toBe("192.168.1.20:8080");
    expect(jrtiHostPort({ ...DEFAULT_JRTI, host: "cams" }, "x:8085")).toBe("cams:8080");
  });
});
