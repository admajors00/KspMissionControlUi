import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { type SwitchesConfig, SwitchesPanel } from "./SwitchesPanel";
import { SwitchesSettings } from "./SwitchesSettings";
import { sanitizeSwitches } from "./switchTargets";

export const switches: FeatureModule = {
  id: "switches",
  panels: [
    definePanel<SwitchesConfig>({
      type: "switches",
      title: "COMMAND SWITCHES",
      category: "GENERAL",
      description: "Your own switches and buttons, each connected to a game command or to one part's action, with status lamps and role permissions.",
      span: 4,
      hazard: true,
      defaultConfig: () => ({ switches: [] }),
      parseConfig: (raw) => ({ switches: sanitizeSwitches(raw.switches) }),
      Panel: SwitchesPanel,
      Settings: SwitchesSettings,
    }),
  ],
};
