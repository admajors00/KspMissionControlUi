import { ELECTRIC_CHARGE } from "../../../shared/domain/resources";
import type { FeatureModule } from "../../app/feature";
import { definePreset } from "../../app/panel";
import { K, resource, resourceMax } from "../../core/api/keys";
import { chart, gauges, list, readouts } from "../../core/layout/instruments";

const EC = resource(ELECTRIC_CHARGE);

export const eecom: FeatureModule = {
  id: "eecom",
  panels: [
    definePreset({
      type: "thermal",
      title: "THERMAL",
      category: "SYSTEMS",
      description: "Hottest part, heat limit and heat shield.",
      span: 4,
      hazard: true,
      modules: () => [
        readouts([
          { key: K.hottestPartTemp, label: "HOTTEST PART", format: "num0", unit: "K", alarmKey: K.hottestPartRatio, redAbove: 0.8 },
          { key: K.hottestPartMax, label: "LIMIT", format: "num0", unit: "K" },
        ]),
        gauges([{ key: K.hottestPartRatio, label: "HEAT %", format: "pct" }]),
        list([
          { key: K.hottestPartName, label: "PART", format: "text" },
          { key: K.heatShieldTemp, label: "HEAT SHIELD", format: "num0", unit: "°C" },
        ]),
        chart([{ key: K.hottestPartTemp, label: "PART TEMP K", format: "num0", color: "#ff6b60", height: 100 }]),
      ],
    }),
    definePreset({
      type: "electrical-crew",
      title: "ELECTRICAL / CREW",
      category: "SYSTEMS",
      description: "Electric charge gauge and chart, crew count.",
      span: 4,
      modules: () => [
        gauges([{ key: EC, label: "EC", format: "num0", max: resourceMax(ELECTRIC_CHARGE) }]),
        readouts([{ key: K.crewCount, label: "CREW", format: "num0", unit: `/ {${K.crewCapacity}:num0}`, tone: "green" }]),
        chart([{ key: EC, label: "EC", format: "num0", height: 100 }]),
      ],
    }),
  ],
};
