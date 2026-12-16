import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { MissionClocksPanel } from "./MissionClocksPanel";
import { TimeWarpPanel } from "./TimeWarpPanel";

export const retro: FeatureModule = {
  id: "retro",
  panels: [
    definePanel({ type: "mission-clocks", title: "MISSION CLOCKS", category: "TRAJECTORY", description: "MET, universal time and warp rate.", span: 4, Panel: MissionClocksPanel }),
    definePanel({ type: "time-warp", title: "TIME WARP CONTROL", category: "TRAJECTORY", description: "Warp selector, warp stop, pause and map view.", span: 4, hazard: true, Panel: TimeWarpPanel }),
  ],
};
