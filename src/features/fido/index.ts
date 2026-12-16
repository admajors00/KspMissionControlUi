import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { ManeuverPanel } from "./ManeuverPanel";
import { OrbitalElementsPanel } from "./OrbitalElementsPanel";
import { OrbitPlotPanel } from "./OrbitPlotPanel";
import { TargetPanel } from "./TargetPanel";

export const fido: FeatureModule = {
  id: "fido",
  panels: [
    definePanel({ type: "orbital-elements", title: "ORBITAL ELEMENTS", category: "TRAJECTORY", description: "Apoapsis, periapsis and the full orbital elements.", span: 4, Panel: OrbitalElementsPanel }),
    definePanel({ type: "orbit-plot", title: "GROUND TRACK — ORBIT PLOT", category: "TRAJECTORY", description: "The orbit drawn around its body (the map).", span: 5, Panel: OrbitPlotPanel }),
    definePanel({ type: "target", title: "TARGET", category: "TRAJECTORY", description: "Target name, range and relative speed.", span: 3, Panel: TargetPanel }),
    definePanel({ type: "maneuver", title: "MANEUVER PLANNING", category: "TRAJECTORY", description: "Create, list and delete maneuver nodes.", span: 12, Panel: ManeuverPanel }),
  ],
};
