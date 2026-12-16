import { useEffect, useState } from "react";
import { canLead, findRole, OBSERVER, permsOf, roleName } from "../../../shared/ops/roles";
import { useMission, useMyRole, useOps, useRoles, useServices } from "../../app/hooks";
import { PushButton, SevenSeg } from "../../ui/components";
import { fmtElapsed } from "../../ui/format";

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function RosterPanel() {
  const { ops } = useServices();
  const pub = useMission();
  const myId = useOps((s) => s.id);
  const role = useMyRole();
  const roles = useRoles();
  const now = useNow();
  const lead = canLead(roles, role, pub.roster);
  const seeHidden = permsOf(roles, role).simsup;
  return (
    <>
      <div className="row" style={{ alignItems: "center", justifyContent: "space-between" }}>
        <SevenSeg label="MISSION CLOCK" value={pub.missionStart ? fmtElapsed(now - pub.missionStart) : "--:--:--"} />
        <div className="dim" style={{ fontSize: 12 }}>
          DIFFICULTY <b style={{ color: "var(--amber)" }}>{pub.difficulty.toUpperCase()}</b>
        </div>
        {lead && (
          <div className="row">
            <PushButton label={pub.missionStart ? "RESTART CLOCK" : "MISSION START"} tone="amber" onPress={() => ops.send({ t: "mission.start" })} />
            <PushButton
              label="RESET LOG"
              onPress={() => {
                if (confirm("Clear the mission log, polls and clock for everyone?")) ops.send({ t: "mission.reset" });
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
    </>
  );
}
