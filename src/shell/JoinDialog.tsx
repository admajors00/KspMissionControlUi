import { useState } from "react";
import { OBSERVER, type Role } from "../../shared/ops/roles";
import { useOps, useRoles, useServices } from "../app/hooks";

/** Stable empty list for store selectors (a new [] each time would re-render forever). */
const EMPTY: never[] = [];

/** Pick a name and a console. */
export function JoinDialog(props: { onClose: () => void }) {
  const { ops } = useServices();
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
        className="modal u-width-dialog"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          ops.join(name, role);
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
          <div className="u-display-grid u-grid-fill-150px u-gap-6px u-margin-top-4px">
            {roles.map((r) => {
              const others = taken(r.id);
              return (
                <label key={r.id} className={`ops-member ${role === r.id ? "me" : ""} u-cursor-pointer`} title={r.description}>
                  <input type="radio" name="role" checked={role === r.id} onChange={() => setRole(r.id)} className="u-margin-right-6px" />
                  <b className="u-display-inline">{r.name}</b>
                  <div className="dim u-font-size-10px">{others.length ? `WITH ${others.join(", ").toUpperCase()}` : r.description}</div>
                </label>
              );
            })}
          </div>
        </div>
        <p className="dim u-font-size-12px u-margin-0">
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
