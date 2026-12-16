import { eventsCsv } from "../../../shared/ops/eventsCsv";
import { useMission } from "../../app/hooks";
import { downloadText } from "../../core/lib/dom";
import { PushButton } from "../../ui/components";
import { EventLog } from "../../widgets/EventLog";

export function LogPanel() {
  const pub = useMission();
  return (
    <>
      <EventLog events={pub.events} start={pub.missionStart} />
      <div className="row" style={{ marginTop: 6 }}>
        <PushButton label="EXPORT CSV" onPress={() => downloadText(`mission-log-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.csv`, eventsCsv(pub.events))} />
        {!pub.debriefPublished && <span className="dim" style={{ fontSize: 11 }}>FAULT DETAILS APPEAR HERE WHEN SIMSUP PUBLISHES THE DEBRIEF.</span>}
      </div>
    </>
  );
}
