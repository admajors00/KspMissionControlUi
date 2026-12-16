import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { type NoteConfig, NotePanel, NoteSettings } from "./Note";

export const note: FeatureModule = {
  id: "note",
  panels: [
    definePanel<NoteConfig>({
      type: "note",
      title: "NOTE",
      category: "GENERAL",
      description: "Text: a checklist, procedure, label or reminder.",
      span: 3,
      defaultConfig: () => ({ text: "" }),
      parseConfig: (raw) => ({ text: typeof raw.text === "string" ? raw.text : "" }),
      Panel: NotePanel,
      Settings: NoteSettings,
    }),
  ],
};
