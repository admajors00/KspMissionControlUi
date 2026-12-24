import { MAP_PREFS } from "./OrbitMapPanel";
import type { FeatureModule } from "../../app/feature";
import { defineModule } from "../../app/module";
import { definePreset } from "../../app/panel";
import { CMD, K } from "../../core/api/keys";
import { buttons, list, readouts, text, widget } from "../../core/layout/instruments";
import { ManeuverNodesPanel } from "./ManeuverNodesPanel";
import { ManeuverPanel } from "./ManeuverPanel";
import { type OrbitMapConfig, OrbitMapPanel, OrbitMapSettings, parseOrbitMap } from "./OrbitMapPanel";
import { OrbitPlotPanel } from "./OrbitPlotPanel";
import { orbitSource, targetSource } from "./sources";
import { TargetPicker } from "./TargetPicker";

const tgt = (field: string, label: string, format: string, unit?: string, hideEmpty?: boolean) => ({ key: `@target.${field}`, label, format, ...(unit ? { unit } : {}), ...(hideEmpty ? { hideEmpty } : {}) });

export const fido: FeatureModule = {
  id: "fido",
  savedPerCopy: [MAP_PREFS],
  sources: [orbitSource, targetSource],
  modules: [
    defineModule({ kind: "orbit-plot", title: "ORBIT PLOT", category: "TRAJECTORY", description: "The orbit drawn around its body (the map).", Render: OrbitPlotPanel }),
    defineModule<OrbitMapConfig>({
      kind: "orbit-map-3d",
      title: "3D ORBIT MAP",
      category: "TRAJECTORY",
      description: "The tilted orbit round a globe you can turn and zoom, with the ground track ahead.",
      defaultConfig: () => parseOrbitMap({}),
      parseConfig: parseOrbitMap,
      Render: OrbitMapPanel,
      Settings: OrbitMapSettings,
    }),
    defineModule({ kind: "target-picker", title: "TARGET PICKER", category: "TRAJECTORY", description: "Choose the target among the vessels (kRPC) and bodies.", Render: TargetPicker }),
    defineModule({ kind: "maneuver", title: "MANEUVER PLANNER", category: "TRAJECTORY", description: "Draw up a maneuver node, or change one, timed from Ap, Pe or the target's orbit plane.", Render: ManeuverPanel }),
    defineModule({ kind: "maneuver-nodes", title: "MANEUVER NODE LIST", category: "TRAJECTORY", description: "The uplinked nodes and the orbit each makes; edit or delete them.", Render: ManeuverNodesPanel }),
  ],
  panels: [
    definePreset({
      type: "orbital-elements",
      title: "ORBITAL ELEMENTS",
      category: "TRAJECTORY",
      description: "Apoapsis, periapsis and the full orbital elements.",
      span: 4,
      modules: () => [
        readouts([
          { key: K.ApA, label: "APOAPSIS", format: "dist", tone: "green" },
          { key: K.PeA, label: "PERIAPSIS", format: "dist", tone: "green", redBelow: "@orbit.safePe" },
        ]),
        list([
          { key: K.referenceBody, label: "REF BODY", format: "text" },
          { key: K.timeToAp, label: "T-AP", format: "duration" },
          { key: K.timeToPe, label: "T-PE", format: "duration" },
          { key: K.inclination, label: "INCLINATION", format: "deg3" },
          { key: K.eccentricity, label: "ECCENTRICITY", format: "num5" },
          { key: K.sma, label: "SEMI-MAJOR AX", format: "dist" },
          { key: K.period, label: "PERIOD", format: "duration" },
          { key: K.argPe, label: "ARG PE", format: "deg2" },
          { key: K.lan, label: "LAN", format: "deg2" },
          { key: K.trueAnomaly, label: "TRUE ANOM", format: "deg2" },
        ]),
        text("⚠ PERIAPSIS BELOW ATMOSPHERE ({@orbit.atmo:dist})", "alert", [{ key: K.PeA, op: "<", ref: "@orbit.atmo" }]),
      ],
    }),
    definePreset({ type: "orbit-plot", title: "GROUND TRACK — ORBIT PLOT", category: "TRAJECTORY", description: "The orbit drawn around its body (the map).", span: 5, modules: () => [widget("orbit-plot")] }),
    definePreset({
      type: "orbit-map-3d",
      title: "3D ORBIT MAP",
      category: "TRAJECTORY",
      description: "The tilted orbit round a globe you can turn and zoom, with the ground track ahead.",
      span: 5,
      // the map's settings were the panel's config before panels were made of modules
      modules: (saved) => [widget("orbit-map-3d", saved)],
    }),
    definePreset({
      type: "target",
      title: "TARGET",
      category: "TRAJECTORY",
      description: "Target, range, relative velocity (X / Y / Z), closest approach and relative inclination.",
      span: 3,
      modules: () => [
        widget("target-picker"),
        list([
          tgt("name", "TGT", "text"),
          tgt("range", "RANGE", "dist"),
          tgt("relVel", "REL VEL", "num1", "m/s"),
          tgt("relX", "X RADIAL", "signed1", "m/s"),
          tgt("relY", "Y NORMAL", "signed1", "m/s"),
          tgt("relZ", "Z PROGRADE", "signed1", "m/s"),
          tgt("closest", "CLOSEST", "dist", undefined, true),
          tgt("timeToCA", "TIME TO CA", "duration", undefined, true),
          tgt("relInc", "REL INC", "num2", "°", true),
        ]),
        buttons([{ label: "CLEAR TARGET", cmd: CMD.clearTarget, enabledWhen: [{ key: "@target.has", op: "true" }] }]),
      ],
    }),
    definePreset({
      type: "maneuver",
      title: "MANEUVER PLANNING",
      category: "TRAJECTORY",
      description: "Draw up a maneuver node, or change one, timed from Ap, Pe or the target's orbit plane.",
      span: 5,
      modules: () => [widget("maneuver")],
    }),
    definePreset({ type: "maneuver-nodes", title: "MANEUVER NODES", category: "TRAJECTORY", description: "The uplinked nodes and the orbit each makes; edit or delete them.", span: 7, modules: () => [widget("maneuver-nodes")] }),
  ],
};
