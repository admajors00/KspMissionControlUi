import type { FeatureModule } from "../../app/feature";
import { defineModule } from "../../app/module";
import { definePreset } from "../../app/panel";
import { widget } from "../../core/layout/instruments";
import { ArmPanel } from "./ArmPanel";
import { DebriefPanel } from "./DebriefPanel";
import { EnginePanel } from "./EnginePanel";
import { FaultsPanel } from "./FaultsPanel";

const SIMSUP = ["simsup"] as const;

/** The simulation supervisor's hidden console: arms faults on any craft, watches them play out, publishes the debrief. */
export const simsup: FeatureModule = {
  id: "simsup",
  modules: [
    defineModule({ kind: "simsup-engine", title: "FAULT ENGINE", category: "SIMSUP", description: "Connect the fault engine, difficulty, cascade, debrief.", requires: SIMSUP, Render: EnginePanel }),
    defineModule({ kind: "simsup-arm", title: "ARM A FAULT", category: "SIMSUP", description: "Pick a craft, a fault, a part and a trigger.", requires: SIMSUP, Render: ArmPanel }),
    defineModule({ kind: "simsup-faults", title: "FAULTS", category: "SIMSUP", description: "Armed and active faults.", requires: SIMSUP, Render: FaultsPanel }),
    defineModule({ kind: "simsup-debrief", title: "FULL LOG (SIMSUP)", category: "SIMSUP", description: "Everything, including hidden fault events.", requires: SIMSUP, Render: DebriefPanel }),
  ],
  panels: [
    definePreset({ type: "simsup-engine", title: "FAULT ENGINE", category: "SIMSUP", description: "Connect the fault engine, difficulty, cascade, debrief.", span: 4, hazard: true, modules: () => [widget("simsup-engine")] }),
    definePreset({ type: "simsup-arm", title: "ARM A FAULT", category: "SIMSUP", description: "Pick a craft, a fault, a part and a trigger.", span: 8, modules: () => [widget("simsup-arm")] }),
    definePreset({ type: "simsup-faults", title: "FAULTS", category: "SIMSUP", description: "Armed and active faults.", span: 12, modules: () => [widget("simsup-faults")] }),
    definePreset({ type: "simsup-debrief", title: "FULL LOG (SIMSUP)", category: "SIMSUP", description: "Everything, including hidden fault events.", span: 12, modules: () => [widget("simsup-debrief")] }),
  ],
};
