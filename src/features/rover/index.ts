import type { FeatureModule } from "../../app/feature";
import { defineModule } from "../../app/module";
import { definePreset } from "../../app/panel";
import { widget } from "../../core/layout/instruments";
import { driveControl } from "./DriveControl";
import { DriveControlPanel } from "./DriveControlPanel";
import { RoverAttitudePanel } from "./RoverAttitudePanel";
import { TrackPanel } from "./TrackPanel";
import { tripRecorder } from "./TripRecorder";

export const rover: FeatureModule = {
  id: "rover",
  modules: [
    defineModule({ kind: "rover-attitude", title: "ROVER ATTITUDE", category: "SURFACE", description: "Car-style attitude indicator with slope and tilt.", Render: RoverAttitudePanel }),
    defineModule({ kind: "drive-control", title: "DRIVE CONTROL", category: "SURFACE", description: "Drive rovers like a car (kRPC): keys, cruise, limits.", Render: DriveControlPanel }),
    defineModule({ kind: "track", title: "TRACK MAP", category: "SURFACE", description: "Breadcrumb map of where the rover has driven.", Render: TrackPanel }),
  ],
  panels: [
    definePreset({ type: "rover-attitude", title: "ATTITUDE — SLOPE / TILT", category: "SURFACE", description: "Car-style attitude indicator with slope and tilt.", span: 4, modules: () => [widget("rover-attitude")] }),
    definePreset({ type: "drive-control", title: "DRIVE CONTROL — WHEELS", category: "SURFACE", description: "Drive rovers like a car (kRPC): keys, cruise, limits.", span: 8, hazard: true, modules: () => [widget("drive-control")] }),
    definePreset({ type: "track", title: "TRACK", category: "SURFACE", description: "Breadcrumb map of where the rover has driven.", span: 4, modules: () => [widget("track")] }),
  ],
  controlSchemes: (s) => [driveControl(s)],
  start: (s) => tripRecorder(s).start(),
};
