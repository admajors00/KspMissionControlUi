import type { FeatureModule } from "../../app/feature";
import { definePreset } from "../../app/panel";
import { action } from "../../core/api/protocol";
import { CMD, K, WARP_RATES } from "../../core/api/keys";
import { buttons, readouts, rotary } from "../../core/layout/instruments";

const warpLabel = (r: number) => `${r >= 1000 ? r / 1000 + "K" : r}×`;

/** Mission clocks and time warp. Warp and pause work without an antenna, so their controls only need the link and the role. */
export const retro: FeatureModule = {
  id: "retro",
  panels: [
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
      description: "Warp selector, warp stop, pause and map view.",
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
      ],
    }),
  ],
};
