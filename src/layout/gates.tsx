import type { ReactNode } from "react";
import { useMyPerms, useOps } from "../app/hooks";
import type { Requirement } from "../app/panel";

/** One gate per Requirement: the panel when it's met, else why it isn't. */
const GATES: Record<Requirement, (p: { children: ReactNode }) => ReactNode> = { ops: OpsGate, simsup: SimSupGate };

/** Draws a panel only when everything its type requires is there. */
export function Gates({ requires = [], children }: { requires?: readonly Requirement[]; children: ReactNode }) {
  return requires.reduceRight<ReactNode>((inner, r) => {
    const Gate = GATES[r];
    return <Gate>{inner}</Gate>;
  }, children);
}

function OpsGate({ children }: { children: ReactNode }) {
  const ready = useOps((s) => s.connected && !!s.pub);
  if (ready) return children;
  return (
    <div className="screen amber">
      NO MISSION OPS HUB. ROLES, POLLS, FLIGHT RULES AND FAULTS RUN IN THE DEV SERVER: OPEN MISSION CONTROL FROM <b>npm run dev</b> (OR{" "}
      <b>npm run preview</b>) ON THE PC THAT HOSTS IT. EVERYTHING ELSE WORKS WITHOUT IT.
    </div>
  );
}

function SimSupGate({ children }: { children: ReactNode }) {
  const perms = useMyPerms();
  const ready = useOps((s) => s.connected && !!s.pub);
  if (ready && perms?.simsup) return children;
  return <div className="screen amber">SIMSUP ONLY: JOIN A ROLE WITH THE SIMSUP PERMISSION (ROLE BUTTON IN THE TOP BAR) ON A DEV-SERVER PAGE.</div>;
}
