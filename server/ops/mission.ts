import type { Difficulty, EngineStatus, Member, MissionEvent, Poll, PollAnswer, PublicState } from "../../shared/ops/protocol";
import { DEFAULT_ROLES, OBSERVER, type Role, type RoleDef, canLead, findRole, permsOf, roleName, sanitizeRoles } from "../../shared/ops/roles";

export const DEFAULT_RULES = [
  "Below 15% electric charge: stop science and non-essential loads.",
  "Two reaction wheels lost: no burns without RCS authority confirmed by GUIDO.",
  "Loss of signal over 5 minutes: CAPCOM calls a comm-loss procedure.",
  "Any station can call HOLD. FLIGHT decides.",
];

/**
 * The shared mission: who is on which console, the open Go/No-Go poll, flight rules, difficulty and the
 * mission log. Pure state with small methods (no sockets), so it can be tested on its own; the hub wraps it.
 */
export class Mission {
  readonly roster = new Map<string, Member>();
  poll: Poll | null = null;
  pollHistory: Poll[] = [];
  rules: string[] = [...DEFAULT_RULES];
  difficulty: Difficulty = "easy";
  missionStart: number | null = null;
  events: MissionEvent[] = [];
  /** Bumped when the log is cleared, so the hub knows to send it again from the start. */
  logEpoch = 0;
  debriefPublished = false;
  engine: EngineStatus = { state: "idle" };
  private eventSeq = 0;
  private pollSeq = 0;

  roles: RoleDef[];

  constructor(
    private readonly now: () => number = Date.now,
    roles: RoleDef[] = DEFAULT_ROLES,
  ) {
    this.roles = sanitizeRoles(roles);
  }

  /** A role id that exists in the table (unknown ones become OBSERVER). */
  private known(role: Role): Role {
    return findRole(this.roles, role) ? role : OBSERVER;
  }

  private name(role: Role | undefined): string {
    return roleName(this.roles, role);
  }

  /** Replace the role table; members on a deleted role move to OBSERVER. */
  setRoles(roles: RoleDef[], by?: string) {
    this.roles = sanitizeRoles(roles);
    for (const m of this.roster.values()) if (!findRole(this.roles, m.role)) m.role = OBSERVER;
    if (this.poll) for (const r of Object.keys(this.poll.answers)) if (!permsOf(this.roles, r).vote) delete this.poll.answers[r];
    this.event({ kind: "system", text: `Roles and permissions updated${by ? ` by ${by}` : ""} (${this.roles.length} roles)` });
  }

  event(e: Omit<MissionEvent, "id" | "at">): MissionEvent {
    const ev: MissionEvent = { id: ++this.eventSeq, at: this.now(), ...e };
    this.events.push(ev);
    if (this.events.length > 3000) this.events.splice(0, this.events.length - 3000);
    return ev;
  }

  join(id: string, name: string, role: Role): Member {
    role = this.known(role);
    const m: Member = { id, name: name.trim().slice(0, 24) || "Anonymous", role, joinedAt: this.now() };
    this.roster.set(id, m);
    this.event({ kind: "system", role, name: m.name, text: `${m.name} on ${this.name(role)}` });
    return m;
  }

  setRole(id: string, role: Role) {
    const m = this.roster.get(id);
    role = this.known(role);
    if (!m || m.role === role) return;
    m.role = role;
    this.event({ kind: "system", role, name: m.name, text: `${m.name} moved to ${this.name(role)}` });
  }

  leave(id: string) {
    const m = this.roster.get(id);
    if (!m) return;
    this.roster.delete(id);
    this.event({ kind: "system", role: m.role, name: m.name, text: `${m.name} left ${this.name(m.role)}` });
  }

  /** A lead role leads; with no lead role on the roster, any voting role may (small crews). */
  canLead(id: string): boolean {
    const m = this.roster.get(id);
    return !!m && canLead(this.roles, m.role, [...this.roster.values()]);
  }

  perms(id: string) {
    return permsOf(this.roles, this.roster.get(id)?.role);
  }

  openPoll(id: string, question: string): Poll {
    const m = this.roster.get(id)!;
    if (this.poll) this.closePoll(id);
    this.poll = { id: `P${++this.pollSeq}`, question: question.trim().slice(0, 140) || "GO/NO-GO", openedBy: m.name, openedAt: this.now(), answers: {} };
    this.event({ kind: "poll", role: m.role, name: m.name, text: `POLL: ${this.poll.question}` });
    return this.poll;
  }

  answer(id: string, pollId: string, answer: PollAnswer) {
    const m = this.roster.get(id);
    if (!m || !this.poll || this.poll.id !== pollId || !permsOf(this.roles, m.role).vote) return;
    this.poll.answers[m.role] = { answer, by: m.name, at: this.now() };
    this.event({ kind: "poll", role: m.role, name: m.name, text: `${this.name(m.role)}: ${answer}` });
  }

  closePoll(id: string) {
    if (!this.poll) return;
    const m = this.roster.get(id);
    this.poll.closedAt = this.now();
    const answers = Object.values(this.poll.answers);
    const nogo = answers.filter((a) => a?.answer === "NO-GO").length;
    const standby = answers.filter((a) => a?.answer === "STANDBY").length;
    const verdict = nogo ? `NO-GO (${nogo})` : standby ? `HOLD (${standby} standing by)` : answers.length ? "GO" : "NO ANSWERS";
    this.event({ kind: "poll", role: m?.role, name: m?.name, text: `POLL CLOSED: ${this.poll.question} → ${verdict}` });
    this.pollHistory = [this.poll, ...this.pollHistory].slice(0, 20);
    this.poll = null;
  }

  setRules(id: string, rules: string[]) {
    const m = this.roster.get(id);
    this.rules = rules.map((r) => r.trim().slice(0, 200)).filter(Boolean).slice(0, 30);
    this.event({ kind: "rule", role: m?.role, name: m?.name, text: `Flight rules updated (${this.rules.length})` });
  }

  start(id: string) {
    const m = this.roster.get(id);
    this.missionStart = this.now();
    this.event({ kind: "system", role: m?.role, name: m?.name, text: "MISSION START" });
  }

  reset(id: string) {
    const m = this.roster.get(id);
    this.missionStart = null;
    this.poll = null;
    this.pollHistory = [];
    this.events = [];
    this.logEpoch++;
    this.debriefPublished = false;
    this.event({ kind: "system", role: m?.role, name: m?.name, text: "Mission log reset" });
  }

  /** The log as one browser may see it: secret events (fault details) only for SimSup or after the debrief. */
  visibleEvents(secret: boolean, after = 0): MissionEvent[] {
    const all = secret || this.debriefPublished;
    return this.events.filter((e) => e.id > after && (all || !e.secret));
  }

  publicState(): PublicState {
    return {
      roster: [...this.roster.values()].sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name)),
      poll: this.poll,
      pollHistory: this.pollHistory,
      rules: this.rules,
      difficulty: this.difficulty,
      missionStart: this.missionStart,
      debriefPublished: this.debriefPublished,
      engine: this.engine,
      roles: this.roles,
    };
  }
}
