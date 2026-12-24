import { BOARDS, BOARD_TITLES, type SwitchboardKind } from "../../../shared/ops/roles";
import type { FeatureModule } from "../../app/feature";
import { defineModule } from "../../app/module";
import { definePreset } from "../../app/panel";
import { widget } from "../../core/layout/instruments";
import { type SwitchboardConfig, SwitchboardPanel } from "./SwitchboardPanel";
import { SwitchboardSettings } from "./SwitchboardSettings";

const parseBoard = (raw: Record<string, unknown> = {}): SwitchboardConfig => ({ kind: BOARDS.includes(raw.kind as SwitchboardKind) ? (raw.kind as SwitchboardKind) : "power" });

export const switchboard: FeatureModule = {
  id: "switchboard",
  modules: [
    defineModule<SwitchboardConfig>({
      kind: "switchboard",
      title: "SWITCHBOARD",
      category: "SYSTEMS",
      description: "Per-part switches for power, propellant, comms or life support (kRPC), with folders.",
      defaultConfig: () => ({ kind: "power" }),
      parseConfig: parseBoard,
      requires: ["krpc"],
      Render: SwitchboardPanel,
      Settings: SwitchboardSettings,
    }),
  ],
  panels: [
    definePreset({
      type: "switchboard",
      title: "SWITCHBOARD",
      category: "SYSTEMS",
      description: "Per-part switches for power, propellant, comms or life support (kRPC), with folders.",
      span: 12,
      // the board's kind was the panel's config before panels were made of modules
      modules: (saved) => [widget("switchboard", { ...parseBoard(saved) })],
      // titled after its board, as long as it holds one
      titleOf: (mods) => {
        const board = mods.find((m) => m.kind === "switchboard");
        return board ? BOARD_TITLES[parseBoard(board.config).kind] : undefined;
      },
    }),
  ],
};
