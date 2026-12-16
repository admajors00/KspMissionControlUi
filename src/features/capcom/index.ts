import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { CommandLogPanel } from "./CommandLogPanel";
import { CriticalCommandsPanel } from "./CriticalCommandsPanel";
import { VehicleSystemsPanel } from "./VehicleSystemsPanel";

export const capcom: FeatureModule = {
  id: "capcom",
  panels: [
    definePanel({ type: "critical-commands", title: "CRITICAL COMMANDS", category: "FLIGHT", description: "Guarded stage, abort, quicksave/load and revert.", span: 8, hazard: true, Panel: CriticalCommandsPanel }),
    definePanel({ type: "vehicle-systems", title: "VEHICLE SYSTEMS", category: "FLIGHT", description: "SAS, RCS, gear, brakes, lights, precision and action groups.", span: 5, Panel: VehicleSystemsPanel }),
    definePanel({ type: "command-log", title: "UPLINK / DOWNLINK LOG", category: "FLIGHT", description: "Every command sent and its answer, plus a raw command line.", span: 7, Panel: CommandLogPanel }),
  ],
};
