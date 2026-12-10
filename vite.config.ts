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

export default defineConfig({
  base: "./",
  plugins: [react(), cameraListRelay()],
  server: { port: 5173 },
  test: { environment: "node" },
} as never);
