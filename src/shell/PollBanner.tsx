import type { PollAnswer } from "../../shared/ops/protocol";
import { permsOf, roleName } from "../../shared/ops/roles";
import { useMyRole, useOps, useRoles, useServices } from "../app/hooks";
import { PushButton } from "../ui/components";

/** Across the top while a poll is open and this console hasn't answered. */
export function PollBanner() {
  const { ops } = useServices();
  const poll = useOps((s) => s.pub?.poll ?? null);
  const role = useMyRole();
  const roles = useRoles();
  if (!poll || !role || !permsOf(roles, role).vote || poll.answers[role]) return null;
  return (
    <div className="ops-banner" role="alert">
      <span>FLIGHT POLLS:</span>
      <b>{poll.question}</b>
      {(["GO", "NO-GO", "STANDBY"] as PollAnswer[]).map((a) => (
        <PushButton key={a} label={`${roleName(roles, role)}: ${a}`} tone={a === "GO" ? "green" : a === "NO-GO" ? "red" : "amber"} onPress={() => ops.send({ t: "poll.answer", pollId: poll.id, answer: a })} />
      ))}
    </div>
  );
}
