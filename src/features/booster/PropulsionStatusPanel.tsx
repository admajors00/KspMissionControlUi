import { useNumbers } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { SevenSeg } from "../../ui/components";
import { fmtClock, fmtNum } from "../../ui/format";
import { StripChart } from "../../widgets/StripChart";

export function PropulsionStatusPanel() {
  const { mass, stage, dvTotal, dvVac, burn, stageCount } = useNumbers(
    { mass: K.mass, stage: K.currentStage, dvTotal: K.dvTotalActual, dvVac: K.dvTotalVac, burn: K.dvBurnTime, stageCount: K.dvStageCount, throttle: K.throttle },
    { chart: true },
  );
  return (
    <>
      <div className="row">
        <SevenSeg label="ΔV REMAINING" value={fmtNum(dvTotal, 0)} unit="m/s" size="big" tone="green" />
        <SevenSeg label="ΔV VACUUM" value={fmtNum(dvVac, 0)} unit="m/s" />
      </div>
      <div className="row">
        <SevenSeg label="MASS" value={fmtNum(mass, 2)} unit="t" />
        <SevenSeg label="STAGE" value={fmtNum(stage, 0)} unit={`/${fmtNum(stageCount, 0)}`} />
        <SevenSeg label="BURN TIME" value={fmtClock(burn)} unit="m:s" />
      </div>
      <StripChart dataKey={K.throttle} label="THROTTLE" color="#ffb000" format={(x) => `${(x * 100).toFixed(0)}%`} height={100} />
    </>
  );
}
