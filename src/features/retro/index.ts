import { GROUND_MAP_PREFS } from "./useGroundMapPrefs";
import type { FeatureModule } from "../../app/feature";
import { defineModule } from "../../app/module";
import { definePreset } from "../../app/panel";
import { action } from "../../core/api/protocol";
import { CMD, K, WARP_RATES } from "../../core/api/keys";
import { buttons, readouts, rotary, widget } from "../../core/layout/instruments";
import { type GroundTrackConfig, GroundTrackMap, GroundTrackSettings, parseGroundTrack } from "./GroundTrackMap";
import { WarpToNodeButton } from "./WarpToNodeButton";

const warpLabel = (r: number) => `${r >= 1000 ? r / 1000 + "K" : r}×`;

/**
 * Mission clocks, time warp and the ground track map. Warp and pause work without an antenna, so their controls only
 * need the link and the role.
 */
export const retro: FeatureModule = {
  id: "retro",
  savedPerCopy: [GROUND_MAP_PREFS],
  modules: [
    defineModule<GroundTrackConfig>({
      kind: "ground-track-map",
      title: "GROUND TRACK MAP",
      category: "TRAJECTORY",
      description: "A flat map of the body: terrain, the path flown and ahead, where the craft comes down, and other craft and places on the surface.",
      defaultConfig: () => parseGroundTrack({}),
      parseConfig: parseGroundTrack,
      Render: GroundTrackMap,
      Settings: GroundTrackSettings,
    }),
    defineModule({
      kind: "warp-to-node",
      title: "WARP TO NODE",
      category: "TRAJECTORY",
      description: "Warps to just before the next maneuver node's burn, slowing down as it gets close.",
      Render: WarpToNodeButton,
    }),
  ],
  panels: [
    definePreset({
      type: "ground-track",
      title: "GROUND TRACK",
      category: "TRAJECTORY",
      description: "A flat map of the body: terrain, the path flown and ahead, where the craft comes down, and other craft and places on the surface.",
      span: 8,
      modules: () => [widget("ground-track-map")],
    }),
    definePreset({
      type: "mission-clocks",
      title: "MISSION CLOCKS",
      category: "TRAJECTORY",
      description: "MET, universal time and warp rate.",
      span: 4,
      modules: () => [
        readouts([{ key: K.missionTime, label: "MISSION ELAPSED TIME  DDD:HH:MM:SS", format: "met" }]),
        readouts([{ key: K.ut, label: "UNIVERSAL TIME", format: "utseg", tone: "green" }]),
        readouts([{ key: K.warpRate, label: "WARP RATE", format: "num0", unit: "×" }]),
      ],
    }),
    definePreset({
      type: "time-warp",
      title: "TIME WARP CONTROL",
      category: "TRAJECTORY",
      description: "Warp selector, warp to the next node, warp stop, pause and map view.",
      span: 4,
      hazard: true,
      modules: () => [
        rotary({ label: "WARP SELECT", key: K.warpIndex, cmd: CMD.timeWarp, options: WARP_RATES.map((r, i) => ({ value: String(i), label: warpLabel(r) })), gate: "role" }),
        buttons(
          [
            { label: "WARP STOP", cmd: action(CMD.timeWarp, 0), face: "red" },
            { label: "PAUSE", cmd: CMD.pause, litKey: K.isPaused, litLabel: "RESUME", litCmd: CMD.unpause, tone: "amber" },
            { label: "MAP VIEW", cmd: CMD.mapToggle },
          ],
          { columns: 0, gate: "role" },
        ),
        widget("warp-to-node"),
      ],
    }),
  ],
};
