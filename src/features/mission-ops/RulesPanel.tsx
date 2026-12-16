import { useState } from "react";
import { canLead } from "../../../shared/ops/roles";
import { useMission, useMyRole, useRoles, useServices } from "../../app/hooks";
import { PushButton } from "../../ui/components";

export function RulesPanel() {
  const { ops } = useServices();
  const pub = useMission();
  const role = useMyRole();
  const roles = useRoles();
  const [edit, setEdit] = useState<string | null>(null);
  const lead = canLead(roles, role, pub.roster);
  return (
    <>
      {edit !== null ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ops.send({ t: "rules.set", rules: edit.split("\n") });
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
    </>
  );
}
