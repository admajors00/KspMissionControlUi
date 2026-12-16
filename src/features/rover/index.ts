import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { driveControl } from "./DriveControl";
import { DriveControlPanel } from "./DriveControlPanel";
import { RoverAttitudePanel } from "./RoverAttitudePanel";
import { TrackPanel } from "./TrackPanel";
import { tripRecorder } from "./TripRecorder";

export const rover: FeatureModule = {
  id: "rover",
  panels: [
    definePanel({ type: "rover-attitude", title: "ATTITUDE — SLOPE / TILT", category: "SURFACE", description: "Car-style attitude indicator with slope and tilt.", span: 4, Panel: RoverAttitudePanel }),
    definePanel({ type: "drive-control", title: "DRIVE CONTROL — WHEELS", category: "SURFACE", description: "Drive rovers like a car (kRPC): keys, cruise, limits.", span: 8, hazard: true, Panel: DriveControlPanel }),
    definePanel({ type: "track", title: "TRACK", category: "SURFACE", description: "Breadcrumb map of where the rover has driven.", span: 4, Panel: TrackPanel }),
  ],
  controlSchemes: (s) => [driveControl(s)],
  start: (s) => tripRecorder(s).start(),
};
