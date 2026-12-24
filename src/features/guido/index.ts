import type { FeatureModule } from "../../app/feature";
import { defineModule } from "../../app/module";
import { definePreset } from "../../app/panel";
import { CMD, K, SAS_MODES, SAS_SHORT } from "../../core/api/keys";
import { readouts, rotary, text, toggles, widget } from "../../core/layout/instruments";
import { flightControl } from "./FlightControl";
import { ManualControlPanel } from "./ManualControlPanel";
import { MechJebPanel } from "./MechJebPanel";
import { NavballInstrument } from "./NavballInstrument";

const deg = (key: string, label: string) => ({ key, label, format: "num1", unit: "°", tone: "green" as const });

export const guido: FeatureModule = {
  id: "guido",
  modules: [
    defineModule({ kind: "navball", title: "NAVBALL", category: "GUIDANCE", description: "KSP-style navball (gimbal) with prograde, normal, radial, maneuver and target markers.", Render: NavballInstrument }),
    defineModule({ kind: "mechjeb", title: "MECHJEB SMART A.S.S.", category: "GUIDANCE", description: "MechJeb attitude commands (needs MechJeb).", requires: ["mod:mechjeb"], Render: MechJebPanel }),
    defineModule({ kind: "manual-control", title: "MANUAL CONTROL", category: "GUIDANCE", description: "Keyboard flying (WASD QE, IJKL HN) and fly-by-wire sliders.", Render: ManualControlPanel }),
  ],
  panels: [
    definePreset({
      type: "navball",
      title: "FLIGHT DIRECTOR / ATTITUDE INDICATOR",
      category: "GUIDANCE",
      description: "KSP-style navball (gimbal) with prograde, normal, radial, maneuver and target markers.",
      span: 5,
      modules: () => [widget("navball"), readouts([deg(K.heading, "HDG"), deg(K.pitch, "PITCH"), deg(K.roll, "ROLL")])],
    }),
    definePreset({
      type: "sas",
      title: "STABILITY AUGMENTATION",
      category: "GUIDANCE",
      description: "SAS and RCS toggles with the SAS mode selector.",
      span: 4,
      modules: () => [
        toggles([
          { label: "SAS", cmd: CMD.sas, stateKey: K.sasValue },
          { label: "RCS", cmd: CMD.rcs, stateKey: K.rcsValue },
        ]),
        rotary({ label: "SAS MODE SELECT", key: K.sasMode, cmd: CMD.setSASMode, options: SAS_MODES.map((m) => ({ value: m, label: SAS_SHORT[m] })), sweep: 300, blankWhenLocked: true }),
        text(`MODE: {${K.sasMode}:text}`, "center"),
      ],
    }),
    definePreset({ type: "mechjeb", title: "MECHJEB SMART A.S.S.", category: "GUIDANCE", description: "MechJeb attitude commands (needs MechJeb).", span: 3, modules: () => [widget("mechjeb")] }),
    definePreset({
      type: "manual-control",
      title: "MANUAL CONTROL — KEYBOARD / FLY-BY-WIRE",
      category: "GUIDANCE",
      description: "Keyboard flying (WASD QE, IJKL HN) and fly-by-wire sliders.",
      span: 12,
      hazard: true,
      modules: () => [widget("manual-control")],
    }),
  ],
  controlSchemes: (s) => [flightControl(s)],
};
