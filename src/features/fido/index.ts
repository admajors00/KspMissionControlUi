import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { ManeuverPanel } from "./ManeuverPanel";
import { OrbitalElementsPanel } from "./OrbitalElementsPanel";
import { type OrbitMapConfig, OrbitMapPanel, OrbitMapSettings, parseOrbitMap } from "./OrbitMapPanel";
import { OrbitPlotPanel } from "./OrbitPlotPanel";
import { TargetPanel } from "./TargetPanel";

export const fido: FeatureModule = {
  id: "fido",
  panels: [
    definePanel({ type: "orbital-elements", title: "ORBITAL ELEMENTS", category: "TRAJECTORY", description: "Apoapsis, periapsis and the full orbital elements.", span: 4, Panel: OrbitalElementsPanel }),
    definePanel({ type: "orbit-plot", title: "GROUND TRACK — ORBIT PLOT", category: "TRAJECTORY", description: "The orbit drawn around its body (the map).", span: 5, Panel: OrbitPlotPanel }),
    definePanel<OrbitMapConfig>({
      type: "orbit-map-3d",
      title: "3D ORBIT MAP",
      category: "TRAJECTORY",
      description: "The tilted orbit round a globe you can turn and zoom, with the ground track ahead.",
      span: 5,
      defaultConfig: () => parseOrbitMap({}),
      parseConfig: parseOrbitMap,
      Panel: OrbitMapPanel,
      Settings: OrbitMapSettings,
    }),
    definePanel({ type: "target", title: "TARGET", category: "TRAJECTORY", description: "Target, range, relative velocity (X / Y / Z), closest approach and relative inclination.", span: 3, Panel: TargetPanel }),
    definePanel({ type: "maneuver", title: "MANEUVER PLANNING", category: "TRAJECTORY", description: "Draw up, edit and delete maneuver nodes, timed from Ap, Pe or the target's orbit plane.", span: 12, Panel: ManeuverPanel }),
  ],
};
