import { useNumbers } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { SevenSeg } from "../../ui/components";
import { fmtMET, fmtNum, fmtUT } from "../../ui/format";

export function MissionClocksPanel() {
  const { met, ut, warp } = useNumbers({ met: K.missionTime, ut: K.ut, warp: K.warpRate });
  return (
    <>
      <SevenSeg label="MISSION ELAPSED TIME  DDD:HH:MM:SS" value={fmtMET(met)} />
      <SevenSeg label="UNIVERSAL TIME" value={fmtUT(ut).replace(/[YD]/g, "")} tone="green" />
      <div className="row">
        <SevenSeg label="WARP RATE" value={fmtNum(warp, 0)} unit="×" />
      </div>
    </>
  );
}
