import { K, resource, resourceMax } from "../api/keys";
import { asNumber } from "../api/protocol";
import { useTelemetry } from "../state/store";
import { Gauge, KV, SevenSeg } from "../ui/components";
import { StripChart } from "../ui/instruments";
import { fmtNum } from "../ui/format";

function useEecom() {
  const v = useTelemetry(
    [K.hottestPartTemp, K.hottestPartMax, K.hottestPartRatio, K.hottestPartName, K.heatShieldTemp, resource("ElectricCharge"), resourceMax("ElectricCharge"), K.crewCount, K.crewCapacity],
    { chart: true },
  );
  return { v, n: v.map((x) => asNumber(x)) };
}

export function ThermalPanel() {
  const { v, n } = useEecom();
  const ratio = n[2];
  return (
    <>
      <div className="row">
        <SevenSeg label="HOTTEST PART" value={fmtNum(n[0], 0)} unit="K" tone={(ratio ?? 0) > 0.8 ? "red" : undefined} />
        <SevenSeg label="LIMIT" value={fmtNum(n[1], 0)} unit="K" />
      </div>
      <Gauge label="HEAT %" value={ratio !== undefined ? ratio * 100 : undefined} max={100} unit="%" />
      <div className="screen">
        <KV
          rows={[
            ["PART", typeof v[3] === "string" ? v[3].toUpperCase() : "----"],
            ["HEAT SHIELD", fmtNum(n[4], 0), "°C"],
          ]}
        />
      </div>
      <StripChart dataKey={K.hottestPartTemp} label="PART TEMP K" color="#ff6b60" height={100} />
    </>
  );
}

export function ElectricalCrewPanel() {
  const { n } = useEecom();
  return (
    <>
      <Gauge label="EC" value={n[5] !== undefined && n[5] >= 0 ? n[5] : undefined} max={n[6]} />
      <div className="row">
        <SevenSeg label="CREW" value={fmtNum(n[7], 0)} unit={`/ ${fmtNum(n[8], 0)}`} tone="green" />
      </div>
      <StripChart dataKey={resource("ElectricCharge")} label="EC" height={100} />
    </>
  );
}
