import type { FeatureModule } from "../../app/feature";
import { defineModule } from "../../app/module";
import { definePreset } from "../../app/panel";
import { widget } from "../../core/layout/instruments";
import { LifeSupportPanel } from "./LifeSupportPanel";

export const surgeon: FeatureModule = {
  id: "surgeon",
  modules: [defineModule({ kind: "life-support", title: "LIFE SUPPORT", category: "SYSTEMS", description: "Kerbalism supplies with time remaining (kRPC).", Render: LifeSupportPanel })],
  panels: [
    definePreset({ type: "life-support", title: "LIFE SUPPORT", category: "SYSTEMS", description: "Kerbalism supplies with time remaining (kRPC).", span: 12, hazard: true, modules: () => [widget("life-support")] }),
  ],
};
