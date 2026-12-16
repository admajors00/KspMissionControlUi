import type { Server } from "node:http";
import type { Plugin } from "vite";
import { OpsHub } from "../ops/hub";

/**
 * Mission operations hub (roles, Go/No-Go polls, flight rules, mission log, SimSup's fault engine) on the
 * dev/preview server's WebSocket path `/__ops`. One hub per server process, shared by every browser.
 */
export function opsPlugin(): Plugin {
  let hub: OpsHub | null = null;
  const start = (http: Server | null | undefined) => {
    if (!http) return; // vitest and middleware mode have no http server
    hub ??= new OpsHub();
    hub.attach(http);
    http.on("close", () => {
      hub?.dispose();
      hub = null;
    });
  };
  return {
    name: "mission-ops-hub",
    configureServer: (server) => start(server.httpServer as Server | null),
    configurePreviewServer: (server) => start(server.httpServer as Server | null),
  };
}
