/**
 * The game gateway: the dev/preview server forwards the three game links on its own origin
 * (see gameGateway() in vite.config.ts):
 *
 *   /__game/telemachus/...  → Telemachus (8085), WebSocket /datalink and HTTP camera snapshots
 *   /__game/krpc/           → kRPC's Protobuf-over-WebSockets server (50001)
 *   /__game/jrti/...        → JRTI (8080), camera list, settings and MJPEG video
 *
 * It is needed when the page arrives through an HTTPS tunnel or reverse proxy (for example a Cloudflare tunnel to
 * port 5173). Only the web port is forwarded, so the game ports can't be reached on that host name, and an HTTPS page
 * may not open plain ws:// or http:// links anyway.
 */

export const GATEWAY_PATH = "/__game";
export type GameService = "telemachus" | "krpc" | "jrti";

/** The parts of `location` this decision needs (a parameter, so it can be tested). */
export interface PageLocation {
  protocol: string;
  hostname: string;
  host: string;
  pathname: string;
}

const page = (): PageLocation | null => (typeof location === "undefined" ? null : location);

/** Host name of "host", "host:port", "[v6]:port" or a URL. */
function hostName(hostOrHostPort: string): string {
  const hp = hostOrHostPort.trim().replace(/^\w+:\/\//, "").replace(/\/.*$/, "");
  if (hp.startsWith("[")) return hp.slice(1, hp.indexOf("]"));
  return hp.split(":")[0];
}

/**
 * Should a link to `host` go through the gateway? Only when this page is HTTPS, came from the dev/preview server (not
 * from Telemachus itself, which has no gateway), and the link points at the machine that served the page. A link
 * typed to some other host is left alone.
 */
export function usesGateway(host: string, loc: PageLocation | null = page()): boolean {
  if (!loc || loc.protocol !== "https:" || loc.pathname.startsWith("/telemachus/")) return false;
  const h = hostName(host);
  return !!h && h.toLowerCase() === loc.hostname.toLowerCase();
}

/** Base URL of one service on the gateway, e.g. "wss://example.com/__game/krpc". */
export function gatewayUrl(service: GameService, scheme: "https" | "wss", loc: PageLocation | null = page()): string {
  return `${scheme}://${loc?.host ?? "localhost"}${GATEWAY_PATH}/${service}`;
}
