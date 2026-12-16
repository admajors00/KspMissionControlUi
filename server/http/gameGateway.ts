import type { ProxyOptions } from "vite";

/**
 * The game gateway (see src/core/links/gateway.ts): the three game links on this server's own origin, for pages that
 * arrive through an HTTPS tunnel (e.g. Cloudflare) where only this web port is reachable. The game runs on this
 * machine. 127.0.0.1 rather than localhost, because Node resolves localhost to ::1 and kRPC on 0.0.0.0 is IPv4 only.
 * Override a target with MC_TELEMACHUS / MC_KRPC / MC_JRTI=host:port.
 * The Origin header is dropped: kRPC only accepts the origins in its settings and JRTI only localhost pages, and
 * through the gateway the request comes from this server anyway.
 */
export function gameGateway(): Record<string, ProxyOptions> {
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
