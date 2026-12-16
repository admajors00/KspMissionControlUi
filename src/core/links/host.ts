/** Host name of a "host:port" string, for defaulting the other links to the Telemachus machine. */
export function hostOf(hostPort: string): string {
  const hp = hostPort.trim().replace(/^\w+:\/\//, "").replace(/\/.*$/, "");
  if (hp.startsWith("[")) return hp.slice(1, hp.indexOf("]"));
  return hp.split(":")[0] || "localhost";
}

/**
 * Where Telemachus is when nothing is saved yet. Served by Telemachus itself (the packaged build) or over https: this
 * page's own host. Opened from another computer (http://<the game PC>:5173): the game runs on the machine that served
 * this page, so use its address. Otherwise localhost. kRPC and JRTI default to the same host as Telemachus.
 */
export function defaultHostPort(): string {
  if (typeof location === "undefined") return "localhost:8085";
  if (location.pathname.startsWith("/telemachus/") || location.protocol === "https:") return location.host;
  const h = location.hostname;
  const local = !h || h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1";
  return local ? "localhost:8085" : `${h.includes(":") && !h.startsWith("[") ? `[${h}]` : h}:8085`;
}
