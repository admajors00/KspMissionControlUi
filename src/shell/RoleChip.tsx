import { roleName } from "../../shared/ops/roles";
import { useMyRole, useOps, useRoles } from "../app/hooks";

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
