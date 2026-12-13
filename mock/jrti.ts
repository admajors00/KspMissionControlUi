/**
 * Mock of the JRTI ("Just Read The Instructions") Hullcam streaming mod, on port 8080 like the real one:
 *   GET  /api/v1/cameras                     camera list
 *   GET  /api/v1/camera/<id>/stream|preview  MJPEG (multipart/x-mixed-replace)
 *   GET  /api/v1/camera/<id>/snapshot        one JPEG
 *   GET  /api/v1/camera/<id>/settings        { fov, fovMin, fovMax, … }
 *   POST /api/v1/camera/<id>/settings        { "fov": n }
 * Like JRTI, it sends CORS headers only to pages served from localhost, so other devices need the dev relay.
 *
 * Each camera renders a real view from its craft: sky, a chequered ground plane with haze, and the OTHER craft
 * as shapes at their true bearings and distances, so a feed can be checked for direction and for seeing other
 * craft. The view follows the craft's heading, pitch and roll.
 */
import http from "node:http";
import jpeg from "jpeg-js";
import type { MockWorldX } from "./krpcWorld";

const R = 600000;
const RAD = Math.PI / 180;
type V3 = [number, number, number];

interface MockCam {
  id: number;
  name: string;
  craft: number;
  /** Camera mount relative to the craft: metres up, and extra yaw/pitch (deg) from the craft's nose. */
  height: number;
  yaw: number;
  pitch: number;
  /** Fixed attitude instead of the craft's (a launch-clamp style cam on the pad). */
  fixed?: { heading: number; pitch: number };
  fov: number;
  fovMin: number;
  fovMax: number;
}

/** East/north/up of a craft relative to the launch pad (small-distance approximation of its zup position). */
function enu(world: MockWorldX, i: number): V3 {
  const z = world.zupOf(i);
  return [z[1], z[2], Math.hypot(z[0], z[1], z[2]) - R];
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Camera basis in ENU from heading (from north, clockwise), pitch (+ up) and bank (+ right side down). */
function basis(heading: number, pitch: number, bank: number) {
  const h = heading * RAD, p = pitch * RAD, b = bank * RAD;
  const f: V3 = [Math.sin(h) * Math.cos(p), Math.cos(h) * Math.cos(p), Math.sin(p)];
  const r0: V3 = [Math.cos(h), -Math.sin(h), 0];
  const u0: V3 = [r0[1] * f[2] - r0[2] * f[1], r0[2] * f[0] - r0[0] * f[2], r0[0] * f[1] - r0[1] * f[0]];
  const r: V3 = [r0[0] * Math.cos(b) - u0[0] * Math.sin(b), r0[1] * Math.cos(b) - u0[1] * Math.sin(b), r0[2] * Math.cos(b) - u0[2] * Math.sin(b)];
  const u: V3 = [u0[0] * Math.cos(b) + r0[0] * Math.sin(b), u0[1] * Math.cos(b) + r0[1] * Math.sin(b), u0[2] * Math.cos(b) + r0[2] * Math.sin(b)];
  return { f, r, u };
}

/** What each mock craft looks like: [width, height] in metres and an RGB colour. */
const LOOKS: Record<string, { w: number; h: number; rgb: V3 }> = {
  ship: { w: 3, h: 16, rgb: [235, 235, 230] },
  relay: { w: 2, h: 2, rgb: [200, 200, 90] },
  rover: { w: 3.5, h: 2.2, rgb: [120, 120, 130] },
};

export function renderView(world: MockWorldX, cam: MockCam, W: number, H: number): Buffer {
  const craft = world.crafts[cam.craft];
  const fl = craft.flight("surface");
  const pos = enu(world, cam.craft);
  const eye: V3 = [pos[0], pos[1], Math.max(pos[2], 0) + cam.height];
  const att = cam.fixed ?? { heading: fl.heading + cam.yaw, pitch: Math.max(-89, Math.min(89, (fl.pitch > 80 ? 0 : fl.pitch) + cam.pitch)) };
  const bank = cam.fixed ? 0 : fl.pitch > 80 ? 0 : fl.roll;
  const { f, r, u } = basis(att.heading, att.pitch, bank);
  const tanH = Math.tan((cam.fov / 2) * RAD);
  const tanV = tanH * (H / W);
  const ground = Math.max(1, eye[2] - Math.max(0, pos[2] - 70) - 0); // eye height above the local ground plane
  const img = Buffer.alloc(W * H * 4);

  // sky and ground
  for (let y = 0; y < H; y++) {
    const ny = (1 - (2 * (y + 0.5)) / H) * tanV;
    for (let x = 0; x < W; x++) {
      const nx = ((2 * (x + 0.5)) / W - 1) * tanH;
      const d: V3 = [f[0] + nx * r[0] + ny * u[0], f[1] + nx * r[1] + ny * u[1], f[2] + nx * r[2] + ny * u[2]];
      const len = Math.hypot(d[0], d[1], d[2]);
      const dz = d[2] / len;
      let c: V3;
      if (dz >= 0) {
        const k = Math.min(1, dz * 2.5);
        c = [150 - 90 * k, 190 - 80 * k, 235 - 30 * k];
      } else {
        const t = ground / -dz;
        const gx = eye[0] + (d[0] / len) * t, gy = eye[1] + (d[1] / len) * t;
        const chk = (Math.floor(gx / 20) + Math.floor(gy / 20)) & 1;
        const base: V3 = chk ? [86, 128, 60] : [72, 110, 50];
        const haze = Math.min(1, t / 3000);
        c = [base[0] + (170 - base[0]) * haze, base[1] + (195 - base[1]) * haze, base[2] + (215 - base[2]) * haze];
      }
      const o = (y * W + x) * 4;
      img[o] = c[0]; img[o + 1] = c[1]; img[o + 2] = c[2]; img[o + 3] = 255;
    }
  }

  // the other craft, as upright boxes, farthest first
  const others = world.crafts
    .map((c, i) => ({ c, i, p: enu(world, i) }))
    .filter(({ i, p }) => i !== cam.craft && Math.hypot(...sub(p, eye)) < 2500)
    .sort((a, b) => Math.hypot(...sub(b.p, eye)) - Math.hypot(...sub(a.p, eye)));
  for (const { c, p } of others) {
    const look = LOOKS[c.type] ?? LOOKS.ship;
    const base: V3 = [p[0], p[1], c.type === "relay" ? p[2] : Math.max(0, p[2] - 70) + (eye[2] - ground)];
    const steps = 24;
    for (let s = 0; s <= steps; s++) {
      const pt: V3 = [base[0], base[1], base[2] + (look.h * s) / steps];
      const v = sub(pt, eye);
      const z = dot(v, f);
      if (z < 1) continue;
      const sx = ((dot(v, r) / z / tanH + 1) / 2) * W;
      const sy = ((1 - dot(v, u) / z / tanV) / 2) * H;
      const half = Math.max(1, ((look.w / 2 / z / tanH) * W) / 2);
      const rows = Math.max(1, ((look.h / steps / z / tanV) * H) / 2 + 1);
      for (let yy = Math.floor(sy - rows); yy <= Math.ceil(sy + rows); yy++) {
        if (yy < 0 || yy >= H) continue;
        for (let xx = Math.floor(sx - half); xx <= Math.ceil(sx + half); xx++) {
          if (xx < 0 || xx >= W) continue;
          const o = (yy * W + xx) * 4;
          const shade = 0.75 + 0.25 * (xx - (sx - half)) / (2 * half + 1);
          img[o] = look.rgb[0] * shade; img[o + 1] = look.rgb[1] * shade; img[o + 2] = look.rgb[2] * shade;
        }
      }
    }
  }
  return Buffer.from(jpeg.encode({ data: img, width: W, height: H }, 70).data);
}

const BOUNDARY = "jrtiboundary";

export function startJrtiMock(world: MockWorldX, port = 8080): http.Server {
  const idx = (name: string) => world.crafts.findIndex((c) => c.name === name);
  const cams: MockCam[] = [
    { id: 10, name: "Rover R-1.NavCam Color", craft: idx("Rover R-1"), height: 1.6, yaw: 0, pitch: -3, fov: 70, fovMin: 50, fovMax: 100 },
    { id: 11, name: "Ground Test Vehicle.LaunchCam", craft: idx("Ground Test Vehicle"), height: 25, yaw: 0, pitch: 0, fixed: { heading: 90, pitch: -2 }, fov: 60, fovMin: 10, fovMax: 90 },
  ].filter((c) => c.craft >= 0);
  const byId = new Map(cams.map((c) => [c.id, c]));

  const cors = (req: http.IncomingMessage, res: http.ServerResponse) => {
    const origin = req.headers.origin;
    if (origin && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }
  };
  const json = (res: http.ServerResponse, v: unknown, code = 200) => {
    res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-cache" });
    res.end(JSON.stringify(v));
  };
  const settings = (c: MockCam) => ({ brightness: 0, contrast: 1, gamma: 1, fov: c.fov, fovMin: c.fovMin, fovMax: c.fovMax, fovLimitMin: 1, fovLimitMax: 120, pan: null });

  const server = http.createServer((req, res) => {
    cors(req, res);
    const url = new URL(req.url ?? "/", "http://jrti");
    const path = url.pathname.replace(/^\/api\/v1/, "");
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "GET, POST");
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
      res.writeHead(204).end();
      return;
    }
    if (path === "/cameras") {
      return json(
        res,
        cams.map((c) => ({
          id: c.id, name: c.name, streaming: true, viewerCount: 0,
          snapshotUrl: `/api/v1/camera/${c.id}/snapshot`, videoUrl: `/api/v1/camera/${c.id}/stream`,
          previewUrl: `/api/v1/camera/${c.id}/preview`, streamUrl: `/viewer.html?id=${c.id}`,
          mic: "none", canPan: false, track: "off", recording: null,
        })),
      );
    }
    const m = path.match(/^\/camera\/(\d+)\/(stream|preview|snapshot|settings)$/);
    const cam = m ? byId.get(Number(m[1])) : undefined;
    if (!m || !cam) return json(res, { error: "not found" }, 404);
    const what = m[2];
    if (what === "settings") {
      if (req.method === "POST") {
        // JRTI refuses changes from web pages on other sites (and needs the key when set)
        const origin = req.headers.origin;
        if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin) && !origin.endsWith(`//${req.headers.host}`)) {
          res.writeHead(403).end("other website");
          return;
        }
        let body = "";
        req.on("data", (d) => (body += d));
        req.on("end", () => {
          try {
            const v = JSON.parse(body || "{}");
            if (typeof v.fov === "number") cam.fov = Math.max(cam.fovMin, Math.min(cam.fovMax, v.fov));
            console.log(`  ◆ JRTI camera ${cam.id} fov → ${cam.fov}`);
          } catch {
            /* ignore bad JSON, like JRTI */
          }
          json(res, settings(cam));
        });
        return;
      }
      return json(res, settings(cam));
    }
    if (what === "snapshot") {
      const jpg = renderView(world, cam, 640, 360);
      res.writeHead(200, { "Content-Type": "image/jpeg", "Content-Length": jpg.length, "Cache-Control": "no-cache" });
      res.end(jpg);
      return;
    }
    const [W, H] = what === "preview" ? [320, 180] : [640, 360];
    res.writeHead(200, { "Content-Type": `multipart/x-mixed-replace; boundary=${BOUNDARY}`, "Cache-Control": "no-cache", Connection: "close" });
    const send = () => {
      const jpg = renderView(world, cam, W, H);
      res.write(`--${BOUNDARY}\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpg.length}\r\n\r\n`);
      res.write(jpg);
      res.write("\r\n");
    };
    send();
    const timer = setInterval(send, 100); // 10 fps
    req.on("close", () => clearInterval(timer));
  });
  server.listen(port, () => console.log(`JRTI MOCK ▸ http://localhost:${port}/api/v1/cameras  (${cams.map((c) => c.name).join(", ")})`));
  return server;
}
