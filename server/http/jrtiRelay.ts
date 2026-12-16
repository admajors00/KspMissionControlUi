import type { Connect, Plugin } from "vite";
import { isHostPort, middlewarePlugin } from "./middleware";

/**
 * Same-origin relay for JRTI's JSON API (camera list, camera settings). JRTI lets only pages served from
 * localhost read it or change settings, so a browser on another device goes through this server instead:
 * GET|POST /__jrti/api/v1/<path>?hp=host:port. Video doesn't need it: MJPEG plays straight from JRTI in <img>.
 */
export function jrtiRelay(): Plugin {
  const handler: Connect.NextHandleFunction = (req, res, next) => {
    const url = new URL(req.url ?? "/", "http://relay");
    if (!url.pathname.startsWith("/__jrti/")) return next();
    const path = url.pathname.slice("/__jrti".length);
    const hp = url.searchParams.get("hp") ?? "";
    const method = req.method ?? "GET";
    if (!isHostPort(hp) || !/^\/api\/v1\/(cameras|camera\/\d+\/settings)$/.test(path) || !["GET", "POST"].includes(method)) {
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
  return middlewarePlugin("jrti-api-relay", handler);
}
