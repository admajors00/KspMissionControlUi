import { CONSUMABLES } from "../../../shared/domain/resources";
import type { FeatureModule } from "../../app/feature";
import { defineModule } from "../../app/module";
import { definePreset } from "../../app/panel";
import { CMD, K, resource, resourceMax } from "../../core/api/keys";
import { chart, gauges, guarded, readouts, text, widget } from "../../core/layout/instruments";
import { StageTable } from "./StageTable";
import { ThrottleLever } from "./ThrottleLever";

const shortName = (r: string) => r.replace("MonoPropellant", "MonoProp").replace("ElectricCharge", "EC").toUpperCase();

export const booster: FeatureModule = {
  id: "booster",
  modules: [
    defineModule({ kind: "throttle-lever", title: "THROTTLE LEVER", category: "PROPULSION", description: "Throttle lever with FULL, CUT and the commanded setting.", Render: ThrottleLever }),
    defineModule({ kind: "stage-table", title: "STAGE ΔV TABLE", category: "PROPULSION", description: "ΔV, TWR and burn time of every stage.", Render: StageTable }),
  ],
  panels: [
    definePreset({
      type: "throttle",
      title: "THROTTLE",
      category: "PROPULSION",
      description: "Throttle lever with full and cut.",
      span: 3,
      hazard: true,
      modules: () => [widget("throttle-lever"), text("DRAG LEVER OR FOCUS + ↑/↓ (SHIFT FINE), Z FULL, X CUT", "hint")],
    }),
    definePreset({
      type: "propulsion-status",
      title: "PROPULSION STATUS",
      category: "PROPULSION",
      description: "ΔV, mass, stage, burn time and throttle chart.",
      span: 5,
      modules: () => [
        readouts([
          { key: K.dvTotalActual, label: "ΔV REMAINING", format: "num0", unit: "m/s", size: "big", tone: "green" },
          { key: K.dvTotalVac, label: "ΔV VACUUM", format: "num0", unit: "m/s" },
        ]),
        readouts([
          { key: K.mass, label: "MASS", format: "num2", unit: "t" },
          { key: K.currentStage, label: "STAGE", format: "num0", unit: `/{${K.dvStageCount}:num0}` },
          { key: K.dvBurnTime, label: "BURN TIME", format: "clock", unit: "m:s" },
        ]),
        chart([{ key: K.throttle, label: "THROTTLE", format: "pct", color: "#ffb000", height: 100 }]),
      ],
    }),
    definePreset({
      type: "staging",
      title: "STAGING",
      category: "PROPULSION",
      description: "Stage switch and the per-stage ΔV table.",
      span: 4,
      hazard: true,
      modules: () => [guarded([{ label: "STAGE", cmd: CMD.stage }], "center"), widget("stage-table")],
    }),
    definePreset({
      type: "consumables",
      title: "CONSUMABLES",
      category: "PROPULSION",
      description: "Gauges for fuel, oxidizer, monoprop, EC and more.",
      span: 12,
      modules: () => [gauges(CONSUMABLES.map((r) => ({ key: resource(r), label: shortName(r), format: "num0", max: resourceMax(r) })), { layout: "grid", hideMissing: true })],
    }),
  ],
};
