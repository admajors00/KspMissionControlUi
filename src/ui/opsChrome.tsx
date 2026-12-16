import { useState } from "react";
import type { PollAnswer } from "../../shared/ops/protocol";
import { OBSERVER, type Role, permsOf, roleName } from "../../shared/ops/roles";
import { joinOps, opsPollAnswer, useMyRole, useOps, useRoles } from "../state/ops";
import { PushButton } from "./components";

/** Stable empty list for store selectors (a new [] each time would re-render forever). */
const EMPTY: never[] = [];

/** Top-bar chip: this browser's console role; opens the join dialog. Hidden with no ops hub. */
export function RoleChip(props: { onOpen: () => void }) {
  const connected = useOps((s) => s.connected);
  const role = useMyRole();
  const name = useOps((s) => s.identity?.name);
  const roles = useRoles();
  if (!connected) return null;
  const rn = roleName(roles, role);
  return (
    <button className={`role-chip ${role ? "" : "none"}`} onClick={props.onOpen} title={role ? `${name} on ${rn}: change console` : "Join the mission: pick your console"}>
      {role ? `${rn} · ${name}` : "JOIN MISSION"}
    </button>
  );
}

/** Pick a name and a console. */
export function JoinDialog(props: { onClose: () => void }) {
  const identity = useOps((s) => s.identity);
  const roster = useOps((s) => s.pub?.roster ?? EMPTY);
  const myId = useOps((s) => s.id);
  const [name, setName] = useState(identity?.name ?? "");
  const roles = useRoles();
  const [role, setRole] = useState<Role>(identity?.role ?? OBSERVER);
  const taken = (r: Role) => roster.filter((m) => m.role === r && m.id !== myId).map((m) => m.name);
  return (
    <div className="modal-scrim" role="dialog" aria-modal="true" aria-label="Join the mission" onClick={props.onClose}>
      <form
        className="modal"
        style={{ width: "min(760px, 94vw)" }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          joinOps(name, role);
          props.onClose();
        }}
      >
        <h2>JOIN THE MISSION</h2>
        <label className="field">
          YOUR NAME
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. GENE" maxLength={24} />
        </label>
        <div className="field">
          CONSOLE
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 6, marginTop: 4 }}>
            {roles.map((r) => {
              const others = taken(r.id);
              return (
                <label key={r.id} className={`ops-member ${role === r.id ? "me" : ""}`} title={r.description} style={{ cursor: "pointer" }}>
                  <input type="radio" name="role" checked={role === r.id} onChange={() => setRole(r.id)} style={{ marginRight: 6 }} />
                  <b style={{ display: "inline" }}>{r.name}</b>
                  <div className="dim" style={{ fontSize: 10 }}>{others.length ? `WITH ${others.join(", ").toUpperCase()}` : r.description}</div>
                </label>
              );
            })}
          </div>
        </div>
        <p className="dim" style={{ fontSize: 12, margin: 0 }}>
          ROLES DECIDE WHO WORKS EACH SWITCHBOARD AND ANSWERS POLLS. SIMSUP IS HIDDEN FROM THE TEAM AND CREATES THE FAILURES.
        </p>
        <div className="row">
          <button className="pb" type="button" onClick={props.onClose}>
            CANCEL
          </button>
          <button className="pb amber-face" type="submit">
            JOIN
          </button>
        </div>
      </form>
    </div>
  );
}

/** Across the top while a poll is open and this console hasn't answered. */
export function PollBanner() {
  const poll = useOps((s) => s.pub?.poll ?? null);
  const role = useMyRole();
  const roles = useRoles();
  if (!poll || !role || !permsOf(roles, role).vote || poll.answers[role]) return null;
  return (
    <div className="ops-banner" role="alert">
      <span>FLIGHT POLLS:</span>
      <b>{poll.question}</b>
      {(["GO", "NO-GO", "STANDBY"] as PollAnswer[]).map((a) => (
        <PushButton key={a} label={`${roleName(roles, role)}: ${a}`} tone={a === "GO" ? "green" : a === "NO-GO" ? "red" : "amber"} onPress={() => opsPollAnswer(poll.id, a)} />
      ))}
    </div>
  );
}
