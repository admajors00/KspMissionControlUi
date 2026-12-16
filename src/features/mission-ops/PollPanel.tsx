import { useState } from "react";
import type { Poll, PollAnswer } from "../../../shared/ops/protocol";
import { canLead, permsOf, roleName } from "../../../shared/ops/roles";
import { useMission, useMyRole, useRoles, useServices } from "../../app/hooks";
import { PushButton } from "../../ui/components";

const ANSWERS: PollAnswer[] = ["GO", "NO-GO", "STANDBY"];

export function PollPanel() {
  const { ops } = useServices();
  const pub = useMission();
  const role = useMyRole();
  const table = useRoles();
  const [q, setQ] = useState("GO/NO-GO FOR LAUNCH");
  const poll = pub.poll;
  const lead = canLead(table, role, pub.roster);
  const stations = pub.roster.filter((m) => permsOf(table, m.role).vote);
  const roles = [...new Set(stations.map((m) => m.role))];
  return (
    <>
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
                  onPress={() => ops.send({ t: "poll.answer", pollId: poll.id, answer: ans })}
                />
              ))}
            </div>
          )}
          {lead && <PushButton label="CLOSE POLL" tone="amber" onPress={() => ops.send({ t: "poll.close" })} />}
        </div>
      ) : lead ? (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            ops.send({ t: "poll.open", question: q });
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
          {pub.pollHistory.slice(0, 3).map((p) => (
            <span key={p.id} style={{ marginRight: 12 }}>
              {p.question} → <b>{verdict(p)}</b>
            </span>
          ))}
        </div>
      )}
    </>
  );
}

/** How a closed poll came out: any NO-GO stops it, any STANDBY holds it. */
function verdict(p: Poll): string {
  const answers = Object.values(p.answers).map((a) => a?.answer);
  if (!answers.length) return "—";
  return answers.includes("NO-GO") ? "NO-GO" : answers.includes("STANDBY") ? "HOLD" : "GO";
}
