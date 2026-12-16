import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { LogPanel } from "./LogPanel";
import { PollPanel } from "./PollPanel";
import { ReportPanel } from "./ReportPanel";
import { RosterPanel } from "./RosterPanel";
import { RulesPanel } from "./RulesPanel";

/** The shared room: who's on which console, the Go/No-Go board, flight rules, anomaly reports and the mission log. */
export const missionOps: FeatureModule = {
  id: "mission-ops",
  panels: [
    definePanel({ type: "mission-roster", title: "FLIGHT CONTROL ROOM", category: "MISSION OPS", description: "Who's on which console, mission clock and start.", span: 5, requires: ["ops"], Panel: RosterPanel }),
    definePanel({ type: "polls", title: "GO / NO-GO", category: "MISSION OPS", description: "Call and answer Go/No-Go polls.", span: 7, hazard: true, requires: ["ops"], Panel: PollPanel }),
    definePanel({ type: "flight-rules", title: "FLIGHT RULES", category: "MISSION OPS", description: "The mission's flight rules.", span: 5, requires: ["ops"], Panel: RulesPanel }),
    definePanel({ type: "report", title: "REPORT AN ANOMALY", category: "MISSION OPS", description: "Log an anomaly to the mission log.", span: 7, requires: ["ops"], Panel: ReportPanel }),
    definePanel({ type: "mission-log", title: "MISSION LOG", category: "MISSION OPS", description: "The shared mission log (and the debrief).", span: 12, requires: ["ops"], Panel: LogPanel }),
  ],
};
