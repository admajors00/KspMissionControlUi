import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { cameraListRelay } from "./server/http/cameraRelay";
import { configEndpoints } from "./server/http/configEndpoints";
import { gameGateway } from "./server/http/gameGateway";
import { jrtiRelay } from "./server/http/jrtiRelay";
import { opsPlugin } from "./server/http/opsPlugin";

export default defineConfig({
  base: "./",
  plugins: [react(), cameraListRelay(), jrtiRelay(), opsPlugin(), configEndpoints()],
  // Listen on every network interface so other computers (LAN, or a Tailscale/VPN address) can open the app.
  // Vite refuses unknown host names: IP addresses always pass, Tailscale MagicDNS names (*.ts.net) are allowed here.
  // config/ changes are fetched live (see server/http/configEndpoints.ts); watching it would reload every open page on each save.
  // Through a tunnel (missioncontrol.majorsmakes.com) the game links go through the gateway (server/http/gameGateway.ts).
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
