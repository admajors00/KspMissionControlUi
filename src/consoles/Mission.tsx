import { useEffect, useState } from "react";
import type { MissionEvent, PollAnswer } from "../../shared/ops/protocol";
import { OBSERVER, canLead, findRole, permsOf, roleName } from "../../shared/ops/roles";
import {
  opsMissionReset,
  opsMissionStart,
  opsPollAnswer,
  opsPollClose,
  opsPollOpen,
  opsReport,
  opsSetRules,
  useMyRole,
  useOps,
  useRoles,
} from "../state/ops";
import { Panel, PushButton, SevenSeg } from "../ui/components";

/**
 * MISSION — the shared room: who's on which console, the Go/No-Go board, flight rules, anomaly reports and the
 * mission log (with the fault timeline once SimSup publishes the debrief). Each panel needs the ops hub.
 */
export function OpsGate(props: { children: React.ReactNode }) {
  const connected = useOps((s) => s.connected);
  const pub = useOps((s) => s.pub);
  if (!connected || !pub)
    return (
      <div className="screen amber">
        NO MISSION OPS HUB. ROLES, POLLS, FLIGHT RULES AND FAULTS RUN IN THE DEV SERVER: OPEN MISSION CONTROL FROM <b>npm run dev</b> (OR{" "}
        <b>npm run preview</b>) ON THE PC THAT HOSTS IT. EVERYTHING ELSE WORKS WITHOUT IT.
      </div>
    );
  return <>{props.children}</>;
}

function fmtClock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function RosterPanel() {
  const pub = useOps((s) => s.pub)!;
  const myId = useOps((s) => s.id);
  const role = useMyRole();
  const roles = useRoles();
  const now = useNow();
  const lead = canLead(roles, role, pub.roster);
  const seeHidden = permsOf(roles, role).simsup;
  return (
    <Panel title="FLIGHT CONTROL ROOM" className="span-5">
      <div className="row" style={{ alignItems: "center", justifyContent: "space-between" }}>
        <SevenSeg label="MISSION CLOCK" value={pub.missionStart ? fmtClock(now - pub.missionStart) : "--:--:--"} />
        <div className="dim" style={{ fontSize: 12 }}>
          DIFFICULTY <b style={{ color: "var(--amber)" }}>{pub.difficulty.toUpperCase()}</b>
        </div>
        {lead && (
          <div className="row">
            <PushButton label={pub.missionStart ? "RESTART CLOCK" : "MISSION START"} tone="amber" onPress={opsMissionStart} />
            <PushButton
              label="RESET LOG"
              onPress={() => {
                if (confirm("Clear the mission log, polls and clock for everyone?")) opsMissionReset();
              }}
            />
          </div>
        )}
      </div>
      <div className="ops-roster" style={{ marginTop: 8 }}>
        {pub.roster
          .filter((m) => !permsOf(roles, m.role).hidden || seeHidden || m.id === myId)
          .map((m) => (
            <div key={m.id} className={`ops-member ${m.id === myId ? "me" : ""}`} title={findRole(roles, m.role)?.description}>
              <b>{roleName(roles, m.role)}</b>
              {m.name}
              {m.id === myId && <span className="dim"> (YOU)</span>}
            </div>
          ))}
      </div>
      <p className="dim" style={{ fontSize: 11, margin: "8px 0 0" }}>
        CONSOLES NOBODY HOLDS:{" "}
        {roles
          .filter((r) => !r.perms.hidden && r.id !== OBSERVER && !pub.roster.some((m) => m.role === r.id))
          .map((r) => r.name)
          .join(" · ") || "NONE"}
      </p>
    </Panel>
  );
}

const ANSWERS: PollAnswer[] = ["GO", "NO-GO", "STANDBY"];

export function PollPanel() {
  const pub = useOps((s) => s.pub)!;
  const role = useMyRole();
  const table = useRoles();
  const [q, setQ] = useState("GO/NO-GO FOR LAUNCH");
  const poll = pub.poll;
  const lead = canLead(table, role, pub.roster);
  const stations = pub.roster.filter((m) => permsOf(table, m.role).vote);
  const roles = [...new Set(stations.map((m) => m.role))];
  return (
    <Panel title="GO / NO-GO" className="span-7" hazard>
      {poll ? (
        <div className="ops-poll">
          <div className="ops-poll-q">{poll.question}</div>
          <div className="ops-poll-grid">
            {roles.map((r) => {
              const a = poll.answers[r];
              return (
                <div key={r} className="ops-poll-cell">
                  <span>{roleName(table, r)}</span>
                  <b className={a?.answer ?? ""}>{a?.answer ?? "…"}</b>
                </div>
              );
            })}
          </div>
          {role && permsOf(table, role).vote && (
            <div className="ops-answer">
              {ANSWERS.map((ans) => (
                <PushButton
                  key={ans}
                  label={`${role}: ${ans}`}
                  lit={poll.answers[role]?.answer === ans}
                  tone={ans === "GO" ? "green" : ans === "NO-GO" ? "red" : "amber"}
                  onPress={() => opsPollAnswer(poll.id, ans)}
                />
              ))}
            </div>
          )}
          {lead && <PushButton label="CLOSE POLL" tone="amber" onPress={opsPollClose} />}
        </div>
      ) : lead ? (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            opsPollOpen(q);
          }}
        >
          <label className="field" style={{ flex: 1 }}>
            POLL QUESTION
            <input value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <button className="pb amber-face" type="submit">CALL THE POLL</button>
        </form>
      ) : (
        <div className="screen dim">NO POLL OPEN. FLIGHT CALLS GO/NO-GO POLLS.</div>
      )}
      {pub.pollHistory.length > 0 && (
        <div className="dim" style={{ fontSize: 11, marginTop: 8 }}>
          LAST:{" "}
          {pub.pollHistory.slice(0, 3).map((p) => {
            const vals = Object.values(p.answers);
            const verdict = vals.some((a) => a?.answer === "NO-GO") ? "NO-GO" : vals.some((a) => a?.answer === "STANDBY") ? "HOLD" : vals.length ? "GO" : "—";
            return (
              <span key={p.id} style={{ marginRight: 12 }}>
                {p.question} → <b>{verdict}</b>
              </span>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

export function RulesPanel() {
  const pub = useOps((s) => s.pub)!;
  const role = useMyRole();
  const roles = useRoles();
  const [edit, setEdit] = useState<string | null>(null);
  const lead = canLead(roles, role, pub.roster);
  return (
    <Panel title="FLIGHT RULES" className="span-5">
      {edit !== null ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            opsSetRules(edit.split("\n"));
            setEdit(null);
          }}
        >
          <textarea value={edit} onChange={(e) => setEdit(e.target.value)} rows={8} style={{ width: "100%", fontFamily: "var(--tech)" }} aria-label="Flight rules, one per line" />
          <div className="row">
            <button className="pb amber-face" type="submit">SAVE RULES</button>
            <button className="pb" type="button" onClick={() => setEdit(null)}>CANCEL</button>
          </div>
        </form>
      ) : (
        <>
          <ol className="ops-rules">
            {pub.rules.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ol>
          {lead && <PushButton label="EDIT RULES" onPress={() => setEdit(pub.rules.join("\n"))} />}
        </>
      )}
    </Panel>
  );
}

export function ReportPanel() {
  const role = useMyRole();
  const [text, setText] = useState("");
  const quick = ["CHARGE FALLING FASTER THAN EXPECTED", "PROPELLANT DROPPING WITH ENGINES OFF", "ATTITUDE NOT HOLDING", "SIGNAL WEAK / LOST", "CO₂ RISING"];
  return (
    <Panel title="REPORT AN ANOMALY" className="span-7">
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          opsReport(text.trim());
          setText("");
        }}
      >
        <label className="field" style={{ flex: 1 }}>
          {role ?? "STATION"} REPORTS
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="WHAT DO YOU SEE? e.g. EC DOWN 2 PERCENT A MINUTE IN SUNLIGHT" />
        </label>
        <button className="pb red-face" type="submit" disabled={!role}>REPORT</button>
      </form>
      <div className="row" style={{ flexWrap: "wrap", marginTop: 6 }}>
        {quick.map((q) => (
          <button key={q} className="role-chip none" disabled={!role} onClick={() => opsReport(q)}>
            {q}
          </button>
        ))}
      </div>
      <p className="dim" style={{ fontSize: 11, margin: "6px 0 0" }}>REPORTS GO TO THE MISSION LOG FOR FLIGHT, AND THEIR TIMING INTO THE DEBRIEF.</p>
    </Panel>
  );
}

export function eventsCsv(events: MissionEvent[]): string {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = events.map((e) => [new Date(e.at).toISOString(), e.met ?? "", e.kind, e.role ?? "", e.name ?? "", e.craft ?? "", e.faultId ?? "", e.secret ? "secret" : "", e.text].map(esc).join(","));
  return ["time,met,kind,role,name,craft,fault,visibility,text", ...rows].join("\n");
}

export function download(name: string, text: string, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function EventLog(props: { events: MissionEvent[]; start: number | null }) {
  const start = props.start ?? props.events[0]?.at ?? Date.now();
  return (
    <div className="ops-log" role="log" aria-label="Mission log">
      {[...props.events].reverse().map((e) => (
        <div key={e.id} className={`ops-log-row ${e.secret ? "secret" : ""}`}>
          <span className="dim">{fmtClock(e.at - start)}</span>
          <span className={`k-${e.kind}`}>{e.role ?? e.kind.toUpperCase()}</span>
          <span>
            {e.secret && "🔒 "}
            {e.text}
            {e.craft && <span className="dim"> · {e.craft}</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

export function LogPanel() {
  const pub = useOps((s) => s.pub)!;
  return (
    <Panel title={pub.debriefPublished ? "MISSION LOG + DEBRIEF" : "MISSION LOG"} className="span-12">
      <EventLog events={pub.events} start={pub.missionStart} />
      <div className="row" style={{ marginTop: 6 }}>
        <PushButton label="EXPORT CSV" onPress={() => download(`mission-log-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.csv`, eventsCsv(pub.events))} />
        {!pub.debriefPublished && <span className="dim" style={{ fontSize: 11 }}>FAULT DETAILS APPEAR HERE WHEN SIMSUP PUBLISHES THE DEBRIEF.</span>}
      </div>
    </Panel>
  );
}
