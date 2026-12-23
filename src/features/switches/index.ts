import type { FeatureModule } from "../../app/feature";
import { defineModule } from "../../app/module";
import { definePreset } from "../../app/panel";
import { widget } from "../../core/layout/instruments";
import { type SwitchesConfig, SwitchesPanel } from "./SwitchesPanel";
import { SwitchesSettings } from "./SwitchesSettings";
import { sanitizeSwitches } from "./switchTargets";

const DESCRIPTION = "Your own switches and buttons, each connected to a game command or to one part's action, with status lamps and role permissions.";

export const switches: FeatureModule = {
  id: "switches",
  modules: [
    defineModule<SwitchesConfig>({
      kind: "switches",
      title: "COMMAND SWITCHES",
      category: "GENERAL",
      description: DESCRIPTION,
      defaultConfig: () => ({ switches: [] }),
      parseConfig: (raw) => ({ switches: sanitizeSwitches(raw.switches) }),
      Render: SwitchesPanel,
      Settings: SwitchesSettings,
    }),
  ],
  panels: [
    definePreset({
      type: "switches",
      title: "COMMAND SWITCHES",
      category: "GENERAL",
      description: DESCRIPTION,
      span: 4,
      hazard: true,
      // the switches were the panel's config before panels were made of modules
      modules: (saved) => [widget("switches", { switches: Array.isArray(saved.switches) ? saved.switches : [] })],
    }),
  ],
};
