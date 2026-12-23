import type { FeatureModule } from "../../app/feature";
import { defineModule } from "../../app/module";
import { definePreset } from "../../app/panel";
import { K } from "../../core/api/keys";
import { lamps, list, widget } from "../../core/layout/instruments";
import { ApiCatalogPanel } from "./ApiCatalogPanel";
import { DownlinkRate } from "./DownlinkRate";
import { ModsPanel } from "./ModsPanel";

export const inco: FeatureModule = {
  id: "inco",
  modules: [
    defineModule({ kind: "downlink-rate", title: "DOWNLINK RATE", category: "COMMS", description: "How often Telemachus sends telemetry to this browser.", Render: DownlinkRate }),
    defineModule({ kind: "mods", title: "INSTALLED MODS", category: "COMMS", description: "Detected mods, unknown keys and errors.", Render: ModsPanel }),
    defineModule({ kind: "api-catalog", title: "API CATALOG", category: "COMMS", description: "Browse every Telemachus key and watch any live.", Render: ApiCatalogPanel }),
  ],
  panels: [
    definePreset({
      type: "data-link",
      title: "DATA LINK",
      category: "COMMS",
      description: "Telemachus link state and downlink rate.",
      span: 4,
      modules: () => [
        list([
          { key: "@link.host", label: "GROUND STN", format: "raw" },
          { key: "@link.carrier", label: "CARRIER", format: "text" },
          { key: "@link.signal", label: "SIGNAL", format: "text" },
          { key: K.version, label: "TELEMACHUS", format: "raw" },
          { key: K.physicsMode, label: "PHYSICS", format: "text" },
          { key: "@link.subscribed", label: "SUBSCRIBED", format: "num0", unit: "keys" },
        ]),
        widget("downlink-rate"),
      ],
    }),
    definePreset({
      type: "commnet",
      title: "COMMNET",
      category: "COMMS",
      description: "CommNet connection, signal and delay.",
      span: 4,
      modules: () => [
        lamps([
          { label: "CONNECTED", color: "green", when: [{ key: K.commConnected, op: "true" }] },
          { label: "NO CONTROL", color: "red", when: [{ key: K.commControl, op: "=", value: "none" }] },
        ]),
        list([
          { key: K.commSignal, label: "SIGNAL STR", format: "pct", unit: "%" },
          { key: K.commControl, label: "CONTROL", format: "text" },
          { key: K.commDelay, label: "DELAY", format: "num2", unit: "s" },
        ]),
      ],
    }),
    definePreset({ type: "mods", title: "INSTALLED MODS (a.mods)", category: "COMMS", description: "Detected mods, unknown keys and errors.", span: 4, modules: () => [widget("mods")] }),
    definePreset({ type: "api-catalog", title: "API CATALOG — LIVE PROBE", category: "COMMS", description: "Browse every Telemachus key and watch any live.", span: 12, modules: () => [widget("api-catalog")] }),
  ],
};
