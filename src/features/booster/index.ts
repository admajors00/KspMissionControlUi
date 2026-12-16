import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { ConsumablesPanel } from "./ConsumablesPanel";
import { PropulsionStatusPanel } from "./PropulsionStatusPanel";
import { StagingPanel } from "./StagingPanel";
import { ThrottlePanel } from "./ThrottlePanel";

export const booster: FeatureModule = {
  id: "booster",
  panels: [
    definePanel({ type: "throttle", title: "THROTTLE", category: "PROPULSION", description: "Throttle lever with full and cut.", span: 3, hazard: true, Panel: ThrottlePanel }),
    definePanel({ type: "propulsion-status", title: "PROPULSION STATUS", category: "PROPULSION", description: "ΔV, mass, stage, burn time and throttle chart.", span: 5, Panel: PropulsionStatusPanel }),
    definePanel({ type: "staging", title: "STAGING", category: "PROPULSION", description: "Stage switch and the per-stage ΔV table.", span: 4, hazard: true, Panel: StagingPanel }),
    definePanel({ type: "consumables", title: "CONSUMABLES", category: "PROPULSION", description: "Gauges for fuel, oxidizer, monoprop, EC and more.", span: 12, Panel: ConsumablesPanel }),
  ],
};
