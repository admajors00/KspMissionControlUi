import type { FeatureModule } from "../../app/feature";
import { type PanelSpec, definePanel } from "../../app/panel";
import type { FieldSpec } from "../../core/layout/fieldSpec";
import { DataFields } from "./DataFields";
import { type DataConfig, DataPanelEditor } from "./DataPanelEditor";

/** What the two data panel types share: they only start out with different fields. */
const shared: Pick<PanelSpec<DataConfig>, "category" | "span" | "parseConfig" | "Panel" | "editor"> = {
  category: "GENERAL",
  span: 4,
  parseConfig: (raw) => ({ fields: Array.isArray(raw.fields) ? (raw.fields as FieldSpec[]) : [] }),
  Panel: DataFields,
  editor: { label: "EDIT FIELDS…", Dialog: DataPanelEditor },
};

export const data: FeatureModule = {
  id: "data",
  panels: [
    definePanel<DataConfig>({
      ...shared,
      type: "data",
      title: "DATA",
      description: "Telemetry readouts you choose: big and seven-segment numbers, list rows, gauges and strip charts.",
      defaultConfig: () => ({ fields: [{ key: "v.altitude", label: "ALTITUDE", view: "seg", format: "dist" }] }),
    }),
    definePanel<DataConfig>({
      ...shared,
      type: "chart",
      title: "STRIP CHART",
      description: "A data panel that starts with a strip chart.",
      defaultConfig: () => ({ fields: [{ key: "v.altitude", label: "ALT", view: "chart", format: "kilo" }] }),
    }),
  ],
};
