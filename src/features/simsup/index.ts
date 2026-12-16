import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { ArmPanel } from "./ArmPanel";
import { DebriefPanel } from "./DebriefPanel";
import { EnginePanel } from "./EnginePanel";
import { FaultsPanel } from "./FaultsPanel";

/** The simulation supervisor's hidden console: arms faults on any craft, watches them play out, publishes the debrief. */
export const simsup: FeatureModule = {
  id: "simsup",
  panels: [
    definePanel({ type: "simsup-engine", title: "FAULT ENGINE", category: "SIMSUP", description: "Connect the fault engine, difficulty, cascade, debrief.", span: 4, hazard: true, requires: ["simsup"], Panel: EnginePanel }),
    definePanel({ type: "simsup-arm", title: "ARM A FAULT", category: "SIMSUP", description: "Pick a craft, a fault, a part and a trigger.", span: 8, requires: ["simsup"], Panel: ArmPanel }),
    definePanel({ type: "simsup-faults", title: "FAULTS", category: "SIMSUP", description: "Armed and active faults.", span: 12, requires: ["simsup"], Panel: FaultsPanel }),
    definePanel({ type: "simsup-debrief", title: "FULL LOG (SIMSUP)", category: "SIMSUP", description: "Everything, including hidden fault events.", span: 12, requires: ["simsup"], Panel: DebriefPanel }),
  ],
};
