import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { ElectricalCrewPanel } from "./ElectricalCrewPanel";
import { ThermalPanel } from "./ThermalPanel";

export const eecom: FeatureModule = {
  id: "eecom",
  panels: [
    definePanel({ type: "thermal", title: "THERMAL", category: "SYSTEMS", description: "Hottest part, heat limit and heat shield.", span: 4, hazard: true, Panel: ThermalPanel }),
    definePanel({ type: "electrical-crew", title: "ELECTRICAL / CREW", category: "SYSTEMS", description: "Electric charge gauge and chart, crew count.", span: 4, Panel: ElectricalCrewPanel }),
  ],
};
