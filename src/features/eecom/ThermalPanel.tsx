import { useNamedTelemetry, useNumbers } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { Gauge, KV, SevenSeg } from "../../ui/components";
import { fmtNum } from "../../ui/format";
import { StripChart } from "../../widgets/StripChart";

/** The hottest part, how near its limit it is, and the heat shield. */
export function ThermalPanel() {
  const { part } = useNamedTelemetry({ part: K.hottestPartName });
  const { temp, limit, ratio, shield } = useNumbers({ temp: K.hottestPartTemp, limit: K.hottestPartMax, ratio: K.hottestPartRatio, shield: K.heatShieldTemp }, { chart: true });
  return (
    <>
      <div className="row">
        <SevenSeg label="HOTTEST PART" value={fmtNum(temp, 0)} unit="K" tone={(ratio ?? 0) > 0.8 ? "red" : undefined} />
        <SevenSeg label="LIMIT" value={fmtNum(limit, 0)} unit="K" />
      </div>
      <Gauge label="HEAT %" value={ratio !== undefined ? ratio * 100 : undefined} max={100} unit="%" />
      <div className="screen">
        <KV
          rows={[
            ["PART", typeof part === "string" ? part.toUpperCase() : "----"],
            ["HEAT SHIELD", fmtNum(shield, 0), "°C"],
          ]}
        />
      </div>
      <StripChart dataKey={K.hottestPartTemp} label="PART TEMP K" color="#ff6b60" height={100} />
    </>
  );
}
