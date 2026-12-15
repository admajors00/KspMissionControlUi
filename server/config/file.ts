import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { resolve } from "node:path";

/**
 * config/default-ui.json: the shipped default layout (tabs) and role table. The dev server reads it live, the game
 * PC writes it (save as default, role edits), and the build bundles it for the packaged UI.
 */
export const CONFIG_FILE = resolve(process.cwd(), "config/default-ui.json");

export function readConfig(file = CONFIG_FILE): Record<string, unknown> {
  try {
    const v = JSON.parse(readFileSync(file, "utf8"));
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

/** Replace some top-level sections of the file, keeping the rest. Written to a temp file first, then renamed. */
export function writeConfigSections(sections: Record<string, unknown>, file = CONFIG_FILE): void {
  const next = { ...readConfig(file), ...sections, version: 2 };
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
}

/**
 * Whether a request comes from the game PC itself: the loopback address, or one of this machine's own addresses
 * (a browser on the game PC that opened the page by its LAN or Tailscale address).
 */
export function isLocalAddress(addr: string | undefined): boolean {
  if (!addr) return false;
  const a = addr.replace(/^::ffff:/, "");
  if (a === "127.0.0.1" || a === "::1" || a.startsWith("127.")) return true;
  for (const list of Object.values(networkInterfaces())) for (const i of list ?? []) if (i.address === a) return true;
  return false;
}

/**
 * Whether an HTTP request or WebSocket upgrade comes from the game PC. A tunnel or reverse proxy running on this
 * machine (cloudflared) connects from loopback for every visitor, so a request it forwarded is never local. Cloudflare
 * always sets cf-connecting-ip at its edge, so a visitor can't remove it to look local.
 */
export function isLocalRequest(req: { socket: { remoteAddress?: string }; headers: Record<string, string | string[] | undefined> }): boolean {
  if (req.headers["cf-connecting-ip"] !== undefined || req.headers["x-forwarded-for"] !== undefined) return false;
  return isLocalAddress(req.socket.remoteAddress);
}
