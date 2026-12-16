import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { ApiCatalogPanel } from "./ApiCatalogPanel";
import { CommNetPanel } from "./CommNetPanel";
import { DataLinkPanel } from "./DataLinkPanel";
import { ModsPanel } from "./ModsPanel";

export const inco: FeatureModule = {
  id: "inco",
  panels: [
    definePanel({ type: "data-link", title: "DATA LINK", category: "COMMS", description: "Telemachus link state and downlink rate.", span: 4, Panel: DataLinkPanel }),
    definePanel({ type: "commnet", title: "COMMNET", category: "COMMS", description: "CommNet connection, signal and delay.", span: 4, Panel: CommNetPanel }),
    definePanel({ type: "mods", title: "INSTALLED MODS (a.mods)", category: "COMMS", description: "Detected mods, unknown keys and errors.", span: 4, Panel: ModsPanel }),
    definePanel({ type: "api-catalog", title: "API CATALOG — LIVE PROBE", category: "COMMS", description: "Browse every Telemachus key and watch any live.", span: 12, Panel: ApiCatalogPanel }),
  ],
};
