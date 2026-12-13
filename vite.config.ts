import { defineConfig, type Connect, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Same-origin relay for Telemachus's camera list. `/telemachus/cameras` sends no CORS headers unless
 * ALLOWED_ORIGINS is set in Telemachus's config.xml, so the browser can't read it from this page directly.
 * The dev/preview server fetches it instead: GET /__telemachus/cameras?hp=host:port.
 * Only that one endpoint is relayed. Camera images don't need this; they load directly through <img>.
 */
function cameraListRelay(): Plugin {
  const handler: Connect.NextHandleFunction = (req, res, next) => {
    const url = new URL(req.url ?? "/", "http://relay");
    if (url.pathname !== "/__telemachus/cameras") return next();
    const hp = url.searchParams.get("hp") ?? "";
    if (!/^[\w.-]+(:\d{1,5})?$/.test(hp)) {
      res.statusCode = 400;
      res.end("expected ?hp=host:port");
      return;
    }
    fetch(`http://${hp}/telemachus/cameras`, { signal: AbortSignal.timeout(3000) })
      .then(async (r) => {
        res.statusCode = r.status;
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        res.end(await r.text());
      })
      .catch(() => {
        res.statusCode = 502;
        res.end("ksp unreachable");
      });
  };
  return {
    name: "telemachus-camera-list-relay",
    configureServer: (server) => void server.middlewares.use(handler),
    configurePreviewServer: (server) => void server.middlewares.use(handler),
  };
}

/**
 * Same-origin relay for JRTI's JSON API (camera list, camera settings). JRTI lets only pages served from
 * localhost read it or change settings, so a browser on another device goes through this server instead:
 * GET|POST /__jrti/api/v1/<path>?hp=host:port. Video doesn't need it: MJPEG plays straight from JRTI in <img>.
 */
function jrtiRelay(): Plugin {
  const handler: Connect.NextHandleFunction = (req, res, next) => {
    const url = new URL(req.url ?? "/", "http://relay");
    if (!url.pathname.startsWith("/__jrti/")) return next();
    const path = url.pathname.slice("/__jrti".length);
    const hp = url.searchParams.get("hp") ?? "";
    const method = req.method ?? "GET";
    if (!/^[\w.-]+(:\d{1,5})?$/.test(hp) || !/^\/api\/v1\/(cameras|camera\/\d+\/settings)$/.test(path) || !["GET", "POST"].includes(method)) {
      res.statusCode = 400;
      res.end("expected /__jrti/api/v1/cameras or /__jrti/api/v1/camera/<id>/settings with ?hp=host:port");
      return;
    }
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const body = method === "POST" ? Buffer.concat(chunks).subarray(0, 64 * 1024).toString("utf8") : undefined;
      fetch(`http://${hp}${path}`, {
        method,
        body,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        signal: AbortSignal.timeout(3000),
      })
        .then(async (r) => {
          res.statusCode = r.status;
          res.setHeader("Content-Type", r.headers.get("content-type") ?? "application/json");
          res.setHeader("Cache-Control", "no-store");
          res.end(await r.text());
        })
        .catch(() => {
          res.statusCode = 502;
          res.end("jrti unreachable");
        });
    });
  };
  return {
    name: "jrti-api-relay",
    configureServer: (server) => void server.middlewares.use(handler),
    configurePreviewServer: (server) => void server.middlewares.use(handler),
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), cameraListRelay(), jrtiRelay()],
  server: { port: 5173 },
  test: { environment: "node" },
} as never);
