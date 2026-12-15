import { defineConfig, type Connect, type Plugin, type ProxyOptions } from "vite";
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

/**
 * Mission operations hub (roles, Go/No-Go polls, flight rules, mission log, SimSup's fault engine) on the
 * dev/preview server's WebSocket path `/__ops`. One hub per server process, shared by every browser.
 */
function opsHub(): Plugin {
  let hub: import("./server/ops/hub").OpsHub | null = null;
  const start = async (http: import("node:http").Server | null | undefined) => {
    if (!http) return; // vitest and middleware mode have no http server
    const { OpsHub } = await import("./server/ops/hub");
    hub ??= new OpsHub();
    hub.attach(http);
    http.on("close", () => {
      hub?.dispose();
      hub = null;
    });
  };
  return {
    name: "mission-ops-hub",
    configureServer: (server) => void start(server.httpServer as import("node:http").Server | null),
    configurePreviewServer: (server) => void start(server.httpServer as import("node:http").Server | null),
  };
}

/**
 * The project default layout and roles, config/default-ui.json, served live so a default saved on the game PC
 * reaches every browser without a rebuild:
 *   GET /__config/default   the file
 *   PUT /__config/default   {tabs}: replace the default tabs (game PC only)
 *   GET /__config/whoami    {local}: is this browser on the game PC?
 */
function configFile(): Plugin {
  const handler = async (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse, next: () => void) => {
    const url = (req.url ?? "").split("?")[0];
    if (!url.startsWith("/__config/")) return next();
    const { CONFIG_FILE, isLocalAddress, readConfig, writeConfigSections } = await import("./server/config/file");
    const local = isLocalAddress(req.socket.remoteAddress);
    const json = (code: number, body: unknown) => {
      res.statusCode = code;
      res.setHeader("content-type", "application/json");
      res.setHeader("cache-control", "no-store");
      res.end(JSON.stringify(body));
    };
    if (url === "/__config/whoami") return json(200, { local });
    if (url !== "/__config/default") return next();
    if (req.method === "GET") return json(200, readConfig());
    if (req.method !== "PUT") return json(405, { error: "GET or PUT" });
    if (!local) {
      res.statusCode = 403;
      return res.end("Only the game PC can change the default layout.");
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    try {
      const { sanitizeTabs } = await import("./src/config/model");
      const tabs = sanitizeTabs(JSON.parse(body).tabs);
      writeConfigSections({ tabs });
      json(200, { ok: true, file: CONFIG_FILE, tabs: tabs.length });
    } catch (e) {
      res.statusCode = 400;
      res.end(`Not saved: ${(e as Error).message}`);
    }
  };
  return {
    name: "mission-control-config",
    configureServer: (server) => void server.middlewares.use(handler),
    configurePreviewServer: (server) => void server.middlewares.use(handler),
  };
}

/**
 * The game gateway (see src/links/gateway.ts): the three game links on this server's own origin, for pages that
 * arrive through an HTTPS tunnel (e.g. Cloudflare) where only this web port is reachable. The game runs on this
 * machine. 127.0.0.1 rather than localhost, because Node resolves localhost to ::1 and kRPC on 0.0.0.0 is IPv4 only.
 * Override a target with MC_TELEMACHUS / MC_KRPC / MC_JRTI=host:port.
 * The Origin header is dropped: kRPC only accepts the origins in its settings and JRTI only localhost pages, and
 * through the gateway the request comes from this server anyway.
 */
function gameGateway(): Record<string, ProxyOptions> {
  const route = (service: string, target: string): [string, ProxyOptions] => [
    `/__game/${service}`,
    {
      target: `http://${target}`,
      ws: true,
      changeOrigin: true,
      rewrite: (path) => path.slice(`/__game/${service}`.length) || "/",
      configure: (proxy) => {
        proxy.on("proxyReq", (req) => req.removeHeader("origin"));
        proxy.on("proxyReqWs", (req) => req.removeHeader("origin"));
        proxy.on("error", () => {}); // game not running: the browser sees the failed request and retries
      },
    },
  ];
  const env = (k: string, dflt: string) => (typeof process !== "undefined" && process.env[k]) || dflt;
  return Object.fromEntries([
    route("telemachus", env("MC_TELEMACHUS", "127.0.0.1:8085")),
    route("krpc", env("MC_KRPC", "127.0.0.1:50001")),
    route("jrti", env("MC_JRTI", "127.0.0.1:8080")),
  ]);
}

export default defineConfig({
  base: "./",
  plugins: [react(), cameraListRelay(), jrtiRelay(), opsHub(), configFile()],
  // Listen on every network interface so other computers (LAN, or a Tailscale/VPN address) can open the app.
  // Vite refuses unknown host names: IP addresses always pass, Tailscale MagicDNS names (*.ts.net) are allowed here.
  // config/ changes are fetched live (see configFile); watching it would reload every open page on each save.
  // Through a tunnel (missioncontrol.majorsmakes.com) the game links go through the gateway (gameGateway above).
  server: {
    port: 5173,
    host: true,
    allowedHosts: [".ts.net", "missioncontrol.majorsmakes.com"],
    watch: { ignored: ["**/config/**"] },
    proxy: gameGateway(),
  },
  preview: { port: 4173, host: true, allowedHosts: [".ts.net", "missioncontrol.majorsmakes.com"], proxy: gameGateway() },
  test: { environment: "node" },
} as never);
