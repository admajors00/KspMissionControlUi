import { eventsCsv } from "../../../shared/ops/eventsCsv";
import { useMemo } from "react";
import { useMission, useOps } from "../../app/hooks";
import { downloadText } from "../../core/lib/dom";
import { PushButton } from "../../ui/components";
import { EventLog } from "../../widgets/EventLog";

export function LogPanel() {
  const pub = useMission();
  const all = useOps((s) => s.events);
  // SimSup's browser is sent the secret events too; the team's log shows them only once the debrief is published
  const events = useMemo(() => (pub.debriefPublished ? all : all.filter((e) => !e.secret)), [all, pub.debriefPublished]);
  return (
    <>
      <EventLog events={events} start={pub.missionStart} />
      <div className="row" style={{ marginTop: 6 }}>
        <PushButton label="EXPORT CSV" onPress={() => downloadText(`mission-log-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.csv`, eventsCsv(events))} />
        {!pub.debriefPublished && <span className="dim" style={{ fontSize: 11 }}>FAULT DETAILS APPEAR HERE WHEN SIMSUP PUBLISHES THE DEBRIEF.</span>}
      </div>
    </>
  );
}
