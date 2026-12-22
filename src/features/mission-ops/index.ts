import type { FeatureModule } from "../../app/feature";
import { defineModule } from "../../app/module";
import { definePreset } from "../../app/panel";
import { widget } from "../../core/layout/instruments";
import { LogPanel } from "./LogPanel";
import { PollPanel } from "./PollPanel";
import { ReportPanel } from "./ReportPanel";
import { RosterPanel } from "./RosterPanel";
import { RulesPanel } from "./RulesPanel";

const OPS = ["ops"] as const;

/** The shared room: who's on which console, the Go/No-Go board, flight rules, anomaly reports and the mission log. */
export const missionOps: FeatureModule = {
  id: "mission-ops",
  modules: [
    defineModule({ kind: "mission-roster", title: "FLIGHT CONTROL ROOM", category: "MISSION OPS", description: "Who's on which console, mission clock and start.", requires: OPS, Render: RosterPanel }),
    defineModule({ kind: "polls", title: "GO / NO-GO", category: "MISSION OPS", description: "Call and answer Go/No-Go polls.", requires: OPS, Render: PollPanel }),
    defineModule({ kind: "flight-rules", title: "FLIGHT RULES", category: "MISSION OPS", description: "The mission's flight rules.", requires: OPS, Render: RulesPanel }),
    defineModule({ kind: "report", title: "REPORT AN ANOMALY", category: "MISSION OPS", description: "Log an anomaly to the mission log.", requires: OPS, Render: ReportPanel }),
    defineModule({ kind: "mission-log", title: "MISSION LOG", category: "MISSION OPS", description: "The shared mission log (and the debrief).", requires: OPS, Render: LogPanel }),
  ],
  panels: [
    definePreset({ type: "mission-roster", title: "FLIGHT CONTROL ROOM", category: "MISSION OPS", description: "Who's on which console, mission clock and start.", span: 5, modules: () => [widget("mission-roster")] }),
    definePreset({ type: "polls", title: "GO / NO-GO", category: "MISSION OPS", description: "Call and answer Go/No-Go polls.", span: 7, hazard: true, modules: () => [widget("polls")] }),
    definePreset({ type: "flight-rules", title: "FLIGHT RULES", category: "MISSION OPS", description: "The mission's flight rules.", span: 5, modules: () => [widget("flight-rules")] }),
    definePreset({ type: "report", title: "REPORT AN ANOMALY", category: "MISSION OPS", description: "Log an anomaly to the mission log.", span: 7, modules: () => [widget("report")] }),
    definePreset({ type: "mission-log", title: "MISSION LOG", category: "MISSION OPS", description: "The shared mission log (and the debrief).", span: 12, modules: () => [widget("mission-log")] }),
  ],
};
