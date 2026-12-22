import type { FeatureModule } from "../../app/feature";
import { defineModule } from "../../app/module";
import { definePreset } from "../../app/panel";
import { CMD, K } from "../../core/api/keys";
import { guarded, toggles, widget } from "../../core/layout/instruments";
import { CommandLogPanel } from "./CommandLogPanel";

export const capcom: FeatureModule = {
  id: "capcom",
  modules: [
    defineModule({ kind: "command-log", title: "UPLINK / DOWNLINK LOG", category: "FLIGHT", description: "Every command sent and its answer, plus a raw command line.", Render: CommandLogPanel }),
  ],
  panels: [
    definePreset({
      type: "critical-commands",
      title: "CRITICAL COMMANDS",
      category: "FLIGHT",
      description: "Guarded stage, abort, quicksave/load and revert.",
      span: 8,
      hazard: true,
      modules: () => [
        guarded([
          { label: "STAGE", cmd: CMD.stage },
          { label: "ABORT", cmd: CMD.abort, armMs: 2000 },
          { label: "QUICKSAVE", cmd: CMD.quickSave },
          { label: "QUICKLOAD", cmd: CMD.quickLoad, armMs: 2000 },
          { label: "REVERT LAUNCH", cmd: CMD.revertToLaunch, armMs: 2000 },
          { label: "REVERT VAB", cmd: CMD.revertToEditor, armMs: 2000 },
        ]),
      ],
    }),
    definePreset({
      type: "vehicle-systems",
      title: "VEHICLE SYSTEMS",
      category: "FLIGHT",
      description: "SAS, RCS, gear, brakes, lights, precision and action groups.",
      span: 5,
      modules: () => [
        toggles(
          [
            { label: "SAS", cmd: CMD.sas, stateKey: K.sasValue },
            { label: "RCS", cmd: CMD.rcs, stateKey: K.rcsValue },
            { label: "GEAR", cmd: CMD.gear, stateKey: K.gearValue },
            { label: "BRAKES", cmd: CMD.brake, stateKey: K.brakeValue, tone: "amber" },
            { label: "LIGHTS", cmd: CMD.light, stateKey: K.lightValue, tone: "amber" },
            { label: "PRECISION", cmd: CMD.precision, stateKey: K.precisionValue, tone: "amber" },
          ],
          4,
        ),
        toggles(
          Array.from({ length: 10 }, (_, i) => ({ label: `AG ${i + 1}`, cmd: CMD.ag(i + 1), stateKey: CMD.agValue(i + 1), tone: "amber" as const })),
          5,
          "ACTION GROUPS",
        ),
      ],
    }),
    definePreset({ type: "command-log", title: "UPLINK / DOWNLINK LOG", category: "FLIGHT", description: "Every command sent and its answer, plus a raw command line.", span: 7, modules: () => [widget("command-log")] }),
  ],
};
