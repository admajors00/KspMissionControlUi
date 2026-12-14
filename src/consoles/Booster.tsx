import { CMD, K, resource, resourceMax } from "../api/keys";
import { TelemetryValue, asNumber } from "../api/protocol";
import { send, useSignal, useTelemetry } from "../state/store";
import { Gauge, GuardedSwitch, PushButton, SevenSeg, ThrottleLever } from "../ui/components";
import { StripChart } from "../ui/instruments";
import { fmtClock, fmtDuration, fmtNum } from "../ui/format";
import { useThrottleUplink } from "./common";

const RESOURCES = ["LiquidFuel", "Oxidizer", "MonoPropellant", "ElectricCharge", "SolidFuel", "XenonGas", "Ablator"];

export function ThrottlePanel() {
  const { canCommand } = useSignal();
  const [thr] = useTelemetry([K.throttle]);
  const sendThrottle = useThrottleUplink();
  const throttle = canCommand ? asNumber(thr) : undefined;
  return (
    <>
      <div className="throttle">
        <ThrottleLever value={throttle} onChange={sendThrottle} disabled={!canCommand} />
        <div className="panel-body">
          <PushButton label="FULL" face="amber" onPress={() => send(CMD.throttleFull)} disabled={!canCommand} />
          <PushButton label="CUT" face="red" onPress={() => send(CMD.throttleZero)} disabled={!canCommand} />
          <SevenSeg label="CMD" value={fmtNum(throttle !== undefined ? throttle * 100 : undefined, 0)} unit="%" size="small" />
        </div>
      </div>
      <p className="dim" style={{ margin: 0, fontSize: 11 }}>
        DRAG LEVER OR FOCUS + ↑/↓ (SHIFT FINE), Z FULL, X CUT
      </p>
    </>
  );
}

export function PropulsionStatusPanel() {
  const [mass, stage, dvTotal, dvVac, burn, stageCount] = useTelemetry([K.mass, K.currentStage, K.dvTotalActual, K.dvTotalVac, K.dvBurnTime, K.dvStageCount], { chart: true });
  return (
    <>
      <div className="row">
        <SevenSeg label="ΔV REMAINING" value={fmtNum(asNumber(dvTotal), 0)} unit="m/s" size="big" tone="green" />
        <SevenSeg label="ΔV VACUUM" value={fmtNum(asNumber(dvVac), 0)} unit="m/s" />
      </div>
      <div className="row">
        <SevenSeg label="MASS" value={fmtNum(asNumber(mass), 2)} unit="t" />
        <SevenSeg label="STAGE" value={fmtNum(asNumber(stage), 0)} unit={`/${fmtNum(asNumber(stageCount), 0)}`} />
        <SevenSeg label="BURN TIME" value={fmtClock(asNumber(burn))} unit="m:s" />
      </div>
      <StripChart dataKey={K.throttle} label="THROTTLE" color="#ffb000" format={(x) => `${(x * 100).toFixed(0)}%`} height={100} />
    </>
  );
}

export function StagingPanel() {
  const { canCommand } = useSignal();
  const [stages] = useTelemetry([K.dvStages]);
  return (
    <>
      <div className="row" style={{ justifyContent: "center" }}>
        <GuardedSwitch label="STAGE" onFire={() => send(CMD.stage)} disabled={!canCommand} />
      </div>
      <StageTable stages={stages} />
    </>
  );
}

export function ConsumablesPanel() {
  return <Resources />;
}

function Resources() {
  const keys = RESOURCES.flatMap((r) => [resource(r), resourceMax(r)]);
  const vals = useTelemetry(keys);
  return (
    <div className="screen" style={{ display: "grid", gap: 6, gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", columnGap: 32 }}>
      {RESOURCES.map((r, i) => {
        const cur = asNumber(vals[i * 2]);
        const max = asNumber(vals[i * 2 + 1]);
        if (cur === undefined || cur < 0 || !max) return null; // -1 = not on vessel
        return <Gauge key={r} label={r.replace("MonoPropellant", "MonoProp").replace("ElectricCharge", "EC").toUpperCase()} value={cur} max={max} />;
      })}
    </div>
  );
}

function StageTable({ stages }: { stages: TelemetryValue | undefined }) {
  const rows = Array.isArray(stages) ? (stages as Record<string, TelemetryValue>[]) : [];
  if (!rows.length) return <div className="screen dim">ΔV DATA UNAVAILABLE</div>;
  const n = (o: Record<string, TelemetryValue>, ...ks: string[]) => {
    for (const k of ks) {
      const v = asNumber(o?.[k]);
      if (v !== undefined) return v;
    }
    return undefined;
  };
  return (
    <div className="screen" style={{ maxHeight: 220, overflow: "auto" }}>
      <table className="table">
        <thead>
          <tr>
            <th>STG</th>
            <th>ΔV</th>
            <th>TWR</th>
            <th>BURN</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s, i) => (
            <tr key={i}>
              <td>{n(s, "stage") ?? i}</td>
              <td>{fmtNum(n(s, "deltaVActual", "dvActual", "deltaV"), 0)}</td>
              <td>{fmtNum(n(s, "TWRActual", "twrActual", "twr"), 2)}</td>
              <td>{fmtDuration(n(s, "stageBurnTime", "burnTime"))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
