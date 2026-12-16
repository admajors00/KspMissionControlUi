import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { CautionPanel } from "./CautionPanel";
import { StageAbortPanel } from "./StageAbortPanel";

export const flight: FeatureModule = {
  id: "flight",
  panels: [
    definePanel({ type: "caution", title: "CAUTION & WARNING", category: "FLIGHT", description: "Master caution and warning lamps.", span: 4, hazard: true, Panel: CautionPanel }),
    definePanel({ type: "stage-abort", title: "STAGE / ABORT", category: "FLIGHT", description: "Guarded STAGE and ABORT switches.", span: 4, hazard: true, Panel: StageAbortPanel }),
  ],
};
