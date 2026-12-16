import { BOARDS, type SwitchboardKind } from "../../../shared/ops/roles";
import { type HandlerTable, anyOf, lead, simsup } from "./types";

const LOG_TEXT_MAX = 300;

/** Polls, flight rules, the mission clock and the log. */
export const missionHandlers: HandlerTable<
  "report" | "action" | "poll.open" | "poll.answer" | "poll.close" | "rules.set" | "mission.start" | "mission.reset" | "difficulty"
> = {
  report: {
    handle({ mission, engine }, { me }, m) {
      mission.event({ kind: "report", role: me.role, name: me.name, craft: m.craft, text: String(m.text).slice(0, LOG_TEXT_MAX) });
      engine.noteReport();
    },
  },
  action: {
    handle({ mission, engine }, { me }, m) {
      const board = BOARDS.includes(m.system as SwitchboardKind) ? (m.system as SwitchboardKind) : undefined;
      mission.event({ kind: "action", role: me.role, name: me.name, craft: m.craft, text: String(m.text).slice(0, LOG_TEXT_MAX) });
      engine.noteAction(m.craft, board, m.part);
    },
  },
  "poll.open": {
    guard: lead("only a lead role (FLIGHT) can call a poll"),
    handle: ({ mission }, from, m) => void mission.openPoll(from.id, String(m.question ?? "")),
  },
  "poll.answer": {
    handle({ mission }, from, m) {
      if (["GO", "NO-GO", "STANDBY"].includes(m.answer)) mission.answer(from.id, m.pollId, m.answer);
    },
  },
  "poll.close": {
    guard: lead("only a lead role (FLIGHT) can close the poll"),
    handle: ({ mission }, from) => void mission.closePoll(from.id),
  },
  "rules.set": {
    guard: lead("only a lead role (FLIGHT) can change flight rules"),
    handle({ mission }, from, m) {
      if (Array.isArray(m.rules)) mission.setRules(from.id, m.rules.map(String));
    },
  },
  "mission.start": { guard: lead(), handle: ({ mission }, from) => void mission.start(from.id) },
  "mission.reset": { guard: lead(), handle: ({ mission }, from) => void mission.reset(from.id) },
  difficulty: {
    guard: anyOf(simsup, lead()),
    handle({ mission }, { me }, m) {
      mission.difficulty = m.value === "hard" ? "hard" : "easy";
      mission.event({ kind: "system", role: me.role, name: me.name, text: `Difficulty: ${mission.difficulty.toUpperCase()}` });
    },
  },
};
