import { ELECTRIC_CHARGE } from "../../../shared/domain/resources";
import { useNumbers } from "../../app/hooks";
import { K, resource, resourceMax } from "../../core/api/keys";
import { Gauge, SevenSeg } from "../../ui/components";
import { fmtNum } from "../../ui/format";
import { StripChart } from "../../widgets/StripChart";

const EC = resource(ELECTRIC_CHARGE);

export function ElectricalCrewPanel() {
  const { ec, ecMax, crew, seats } = useNumbers({ ec: EC, ecMax: resourceMax(ELECTRIC_CHARGE), crew: K.crewCount, seats: K.crewCapacity }, { chart: true });
  return (
    <>
      <Gauge label="EC" value={ec !== undefined && ec >= 0 ? ec : undefined} max={ecMax} />
      <div className="row">
        <SevenSeg label="CREW" value={fmtNum(crew, 0)} unit={`/ ${fmtNum(seats, 0)}`} tone="green" />
      </div>
      <StripChart dataKey={EC} label="EC" height={100} />
    </>
  );
}
