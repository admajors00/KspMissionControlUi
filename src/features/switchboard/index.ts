import { BOARDS, BOARD_TITLES, type SwitchboardKind } from "../../../shared/ops/roles";
import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { type SwitchboardConfig, SwitchboardPanel } from "./SwitchboardPanel";
import { SwitchboardSettings } from "./SwitchboardSettings";

export const switchboard: FeatureModule = {
  id: "switchboard",
  panels: [
    definePanel<SwitchboardConfig>({
      type: "switchboard",
      title: "SWITCHBOARD",
      category: "SYSTEMS",
      description: "Per-part switches for power, propellant, comms or life support (kRPC), with folders.",
      span: 12,
      defaultConfig: () => ({ kind: "power" }),
      parseConfig: (raw) => ({ kind: BOARDS.includes(raw.kind as SwitchboardKind) ? (raw.kind as SwitchboardKind) : "power" }),
      titleOf: ({ kind }) => BOARD_TITLES[kind],
      Panel: SwitchboardPanel,
      Settings: SwitchboardSettings,
    }),
  ],
};
