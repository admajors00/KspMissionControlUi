import type { FeatureModule } from "../../app/feature";
import { defineModule } from "../../app/module";
import { definePreset } from "../../app/panel";
import { CMD, K } from "../../core/api/keys";
import { type Condition, guarded, lamps, masterAlarm, text, widget } from "../../core/layout/instruments";
import { SignalLine } from "./SignalLine";

const is = (key: string): Condition => ({ key, op: "true" });
const LINK_OK = is("@link.ok");
const SIGNAL_OK = is("@link.signalOk");

/** Caution & warning: the master alarm and lamps derived from live telemetry, and the stage / abort switches. */
export const flight: FeatureModule = {
  id: "flight",
  modules: [defineModule({ kind: "signal-line", title: "SIGNAL LINE", category: "FLIGHT", description: "The craft's signal in words, amber when not nominal.", Render: SignalLine })],
  panels: [
    definePreset({
      type: "caution",
      title: "CAUTION & WARNING",
      category: "FLIGHT",
      description: "Master caution and warning lamps.",
      span: 4,
      hazard: true,
      modules: () => [
        masterAlarm({
          label: "MASTER ALARM",
          any: [is("@link.lost"), is("@link.badSignal"), is(K.abortValue), { key: K.geeForce, op: ">", value: 8 }, { key: K.hottestPartRatio, op: ">", value: 0.8 }],
        }),
        lamps([
          { label: "LINK", color: "green", when: [LINK_OK] },
          { label: "LOS", color: "red", blink: true, when: [is("@link.lost")] },
          { label: "NO PWR", color: "red", when: [LINK_OK, { key: "@link.code", op: "=", value: 2 }] },
          { label: "ANT OFF", color: "amber", when: [LINK_OK, { key: "@link.code", op: "=", value: 3 }] },
          { label: "NO ANT", color: "red", when: [LINK_OK, { key: "@link.code", op: "=", value: 4 }] },
          { label: "NOT IN FLT", color: "amber", when: [LINK_OK, { key: "@link.code", op: "=", value: 5 }] },
          { label: "PAUSE", color: "white", when: [is("@link.paused")] },
          { label: "WARP", color: "amber", when: [LINK_OK, { key: K.warpRate, op: ">", value: 1 }] },
          { label: "SAS", color: "green", when: [SIGNAL_OK, is(K.sasValue)] },
          { label: "RCS", color: "green", when: [SIGNAL_OK, is(K.rcsValue)] },
          { label: "GEAR", color: "green", when: [SIGNAL_OK, is(K.gearValue)] },
          { label: "BRAKE", color: "amber", when: [SIGNAL_OK, is(K.brakeValue)] },
          { label: "LIGHTS", color: "white", when: [SIGNAL_OK, is(K.lightValue)] },
          { label: "ABORT", color: "red", blink: true, when: [SIGNAL_OK, is(K.abortValue)] },
          { label: "HIGH G", color: "amber", when: [SIGNAL_OK, { key: K.geeForce, op: ">", value: 6 }], alarmWhen: [{ key: K.geeForce, op: ">", value: 8 }], alarmColor: "red" },
          {
            label: "OVERHEAT",
            color: "amber",
            when: [SIGNAL_OK, { key: K.hottestPartRatio, op: ">", value: 0.6 }],
            alarmWhen: [{ key: K.hottestPartRatio, op: ">", value: 0.8 }],
            alarmColor: "red",
            alarmBlink: true,
          },
          { label: "COMM", color: "green", when: [LINK_OK, { key: K.commConnected, op: "notFalse" }], hint: "comm.connected (CommNet)" },
        ]),
        widget("signal-line"),
      ],
    }),
    definePreset({
      type: "stage-abort",
      title: "STAGE / ABORT",
      category: "FLIGHT",
      description: "Guarded STAGE and ABORT switches.",
      span: 4,
      hazard: true,
      modules: () => [
        guarded([
          { label: "STAGE", cmd: CMD.stage },
          { label: "ABORT", cmd: CMD.abort, armMs: 2000 },
        ]),
        text("LIFT GUARD, THEN FLIP. ABORT REQUIRES A SECOND FLIP WITHIN 2 S.", "hint"),
      ],
    }),
  ],
};
