import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { sanitizeTabs } from "../../shared/config/model";
import { CONFIG_FILE, isLocalRequest, readConfig, writeConfigSections } from "../config/file";
import { middlewarePlugin } from "./middleware";

/**
 * The project default layout and roles, config/default-ui.json, served live so a default saved on the game PC
 * reaches every browser without a rebuild:
 *   GET /__config/default   the file
 *   PUT /__config/default   {tabs}: replace the default tabs (game PC only)
 *   GET /__config/whoami    {local}: is this browser on the game PC?
 */
export function configEndpoints(): Plugin {
  const handler = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = (req.url ?? "").split("?")[0];
    if (!url.startsWith("/__config/")) return next();
    const local = isLocalRequest(req);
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
      const tabs = sanitizeTabs(JSON.parse(body).tabs);
      writeConfigSections({ tabs });
      json(200, { ok: true, file: CONFIG_FILE, tabs: tabs.length });
    } catch (e) {
      res.statusCode = 400;
      res.end(`Not saved: ${(e as Error).message}`);
    }
  };
  return middlewarePlugin("mission-control-config", handler);
}
