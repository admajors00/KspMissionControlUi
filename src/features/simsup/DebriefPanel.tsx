import { eventsCsv } from "../../../shared/ops/eventsCsv";
import { useOps } from "../../app/hooks";
import { downloadText } from "../../core/lib/dom";
import { PushButton } from "../../ui/components";
import { EventLog } from "../../widgets/EventLog";

/** Stable empty list for store selectors (a new [] each time would re-render forever). */
const EMPTY: never[] = [];

export function DebriefPanel() {
  // the module requires SimSup, and the hub sends SimSup every event, secret ones included
  const events = useOps((s) => s.events);
  const start = useOps((s) => s.pub?.missionStart ?? null);
  const faults = useOps((s) => s.sim?.faults ?? EMPTY);
  return (
    <>
      <EventLog events={events} start={start} />
      <div className="row" style={{ marginTop: 6 }}>
        <PushButton label="EXPORT LOG CSV" onPress={() => downloadText(`simsup-log-${Date.now()}.csv`, eventsCsv(events))} />
        <PushButton label="EXPORT FAULTS JSON" onPress={() => downloadText(`faults-${Date.now()}.json`, JSON.stringify(faults, null, 2), "application/json")} />
      </div>
    </>
  );
}
