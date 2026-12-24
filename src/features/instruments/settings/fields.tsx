import type { SettingsProps } from "../../../app/panel";
import type { GaugesConfig } from "../../../core/layout/instruments";
import { TONE_OPTIONS, TRACE_OPTIONS, KEY, LABEL, FORMAT, UNIT, LON, RED_BELOW, RED_ABOVE, newField, fieldsSettings } from "./common";

/** Settings of the data modules: readouts, list, chart, gauges and dial. */

export const ReadoutsSettings = fieldsSettings(
  [
    KEY(),
    LABEL,
    FORMAT,
    UNIT(),
    {
      field: "size",
      label: "SIZE",
      type: "select",
      options: [
        { value: "", label: "NORMAL" },
        { value: "big", label: "BIG" },
        { value: "small", label: "SMALL" },
      ],
    },
    { field: "tone", label: "TONE", type: "select", options: TONE_OPTIONS, more: true },
    RED_BELOW,
    RED_ABOVE,
    { field: "alarmKey", label: "LIMITS TEST THIS KEY", type: "key", more: true, placeholder: "the shown key" },
    LON,
  ],
  [{ label: "+ READOUT", make: () => newField() }],
);

export const ListSettings = fieldsSettings(
  [KEY(), LABEL, FORMAT, UNIT(), { field: "hideEmpty", label: "HIDE WHEN EMPTY", type: "check", more: true }, LON],
  [{ label: "+ ROW", make: () => newField() }],
);

export const ChartSettings = fieldsSettings(
  [
    KEY(),
    LABEL,
    FORMAT,
    { field: "color", label: "TRACE", type: "select", options: TRACE_OPTIONS },
    { field: "height", label: "HEIGHT PX", type: "number", placeholder: "150", more: true },
    UNIT(true),
  ],
  [{ label: "+ CHART", make: () => newField({ format: "num1" }) }],
  "CHARTS DRAW A TELEMACHUS KEY'S RECENT HISTORY (NOT @ COMPUTED VALUES).",
);

const GaugeTable = fieldsSettings(
  [KEY(), LABEL, { field: "max", label: "FULL SCALE", type: "limit", placeholder: "100 OR KEY" }, FORMAT, UNIT(true)],
  [{ label: "+ GAUGE", make: () => newField({ format: "num0" }) }],
  "FULL SCALE IS A NUMBER OR A KEY (r.resourceMax[LiquidFuel]). PERCENT FORMAT READS 0–1 AS 0–100 %.",
);

export function GaugesSettings(props: SettingsProps<GaugesConfig>) {
  const { config, setConfig } = props;
  return (
    <>
      <GaugeTable config={config} setConfig={setConfig} />
      <div className="mod-opts">
        <label>
          ARRANGE
          <select value={config.layout ?? "column"} onChange={(e) => setConfig({ layout: e.target.value as GaugesConfig["layout"] })}>
            <option value="column">ONE ABOVE THE OTHER</option>
            <option value="grid">COLUMNS ON A SCREEN</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={!!config.hideMissing} onChange={(e) => setConfig({ hideMissing: e.target.checked || undefined })} />
          HIDE GAUGES WITH NO VALUE (NOT ABOARD)
        </label>
      </div>
    </>
  );
}

export const DialSettings = fieldsSettings(
  [KEY(), LABEL, { field: "min", label: "ZERO", type: "limit", placeholder: "0" }, { field: "max", label: "FULL SCALE", type: "limit", placeholder: "100" }, FORMAT, UNIT(true), RED_BELOW, RED_ABOVE],
  [{ label: "+ DIAL", make: () => newField({ format: "num0" }) }],
);
