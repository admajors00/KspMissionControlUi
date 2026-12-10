import { K, resource, resourceMax } from "../api/keys";
import { asNumber } from "../api/protocol";
import { useTelemetry } from "../state/store";
import { Gauge, KV, Panel, SevenSeg } from "../ui/components";
import { StripChart } from "../ui/instruments";
import { fmtNum } from "../ui/format";
import { StationGrid } from "../ui/layout";
import { DataPanel } from "../ui/datapanel";

export function EecomConsole() {
  const v = useTelemetry(
    [K.staticPressure, K.atmoDensity, K.atmoTemp, K.extTemp, K.mach, K.dynPressure, K.ias, K.hottestPartTemp, K.hottestPartMax, K.hottestPartRatio, K.hottestPartName, K.heatShieldTemp, resource("ElectricCharge"), resourceMax("ElectricCharge"), K.crewCount, K.crewCapacity, K.biome],
    { chart: true },
  );
  const n = v.map((x) => asNumber(x));
  const ratio = n[9];
  return (
    <StationGrid station="eecom">
      <DataPanel
        id="ATMOSPHERE"
        title="ATMOSPHERE"
        span={4}
        fields={[
          { key: K.staticPressure, label: "STATIC P", view: "seg", format: "num2", unit: "kPa", tone: "green" },
          { key: K.dynPressure, label: "DYN Q", view: "seg", format: "num2", unit: "kPa", redAbove: 40 },
          { key: K.atmoDensity, label: "DENSITY", view: "row", format: "num4", unit: "kg/m³" },
          { key: K.atmoTemp, label: "ATMO TEMP", view: "row", format: "num1", unit: "K" },
          { key: K.extTemp, label: "EXT TEMP", view: "row", format: "num1", unit: "K" },
          { key: K.mach, label: "MACH", view: "row", format: "num2" },
          { key: K.ias, label: "IAS", view: "row", format: "num1", unit: "m/s" },
          { key: K.biome, label: "BIOME", view: "row", format: "text" },
          { key: K.dynPressure, label: "Q kPa", view: "chart", format: "num1", color: "#ffb000", height: 100 },
        ]}
      />

      <Panel title="THERMAL" className="span-4" hazard>
        <div className="row">
          <SevenSeg label="HOTTEST PART" value={fmtNum(n[7], 0)} unit="K" tone={(ratio ?? 0) > 0.8 ? "red" : undefined} />
          <SevenSeg label="LIMIT" value={fmtNum(n[8], 0)} unit="K" />
        </div>
        <Gauge label="HEAT %" value={ratio !== undefined ? ratio * 100 : undefined} max={100} unit="%" />
        <div className="screen">
          <KV
            rows={[
              ["PART", typeof v[10] === "string" ? v[10].toUpperCase() : "----"],
              ["HEAT SHIELD", fmtNum(n[11], 0), "°C"],
            ]}
          />
        </div>
        <StripChart dataKey={K.hottestPartTemp} label="PART TEMP K" color="#ff6b60" height={100} />
      </Panel>

      <Panel title="ELECTRICAL / CREW" className="span-4">
        <Gauge label="EC" value={n[12] !== undefined && n[12] >= 0 ? n[12] : undefined} max={n[13]} />
        <div className="row">
          <SevenSeg label="CREW" value={fmtNum(n[14], 0)} unit={`/ ${fmtNum(n[15], 0)}`} tone="green" />
        </div>
        <StripChart dataKey={resource("ElectricCharge")} label="EC" height={100} />
      </Panel>
    </StationGrid>
  );
}
