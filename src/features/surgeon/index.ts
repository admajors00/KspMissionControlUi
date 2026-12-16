import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { LifeSupportPanel } from "./LifeSupportPanel";

export const surgeon: FeatureModule = {
  id: "surgeon",
  panels: [
    definePanel({ type: "life-support", title: "LIFE SUPPORT", category: "SYSTEMS", description: "Kerbalism supplies with time remaining (kRPC).", span: 12, hazard: true, Panel: LifeSupportPanel }),
  ],
};
