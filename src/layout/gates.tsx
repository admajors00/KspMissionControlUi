import type { ReactNode } from "react";
import { useLinkState, useModInstalled, useMyPerms, useOps } from "../app/hooks";
import type { Requirement } from "../app/panel";
import { KRPC } from "../core/links/ids";
import { NeedsKrpc, NeedsMod } from "../widgets/Needs";

interface GateProps {
  /** What is gated, for the notice ("SWITCHBOARD"). */
  what: string;
  children: ReactNode;
}

/** One gate per kind of requirement: the module when it's met, else why it isn't. */
function gateFor(r: Requirement): (p: GateProps) => ReactNode {
  if (r === "ops") return OpsGate;
  if (r === "simsup") return SimSupGate;
  if (r === "krpc") return KrpcGate;
  const mod = r.slice("mod:".length);
  return function ModGate(p) {
    return useModInstalled(mod) ? p.children : <NeedsMod what={p.what} mod={mod} />;
  };
}

/** Draws a module only when everything its type requires is there. */
export function Gates({ requires = [], what, children }: { requires?: readonly Requirement[]; what: string; children: ReactNode }) {
  return requires.reduceRight<ReactNode>((inner, r) => {
    const Gate = gateFor(r);
    return (
      <Gate key={r} what={what}>
        {inner}
      </Gate>
    );
  }, children);
}

function OpsGate({ children }: GateProps) {
  const ready = useOps((s) => s.connected && !!s.pub);
  if (ready) return children;
  return (
    <div className="screen amber needs">
      NO MISSION OPS HUB. ROLES, POLLS, FLIGHT RULES AND FAULTS RUN IN THE DEV SERVER: OPEN MISSION CONTROL FROM <b>npm run dev</b> (OR{" "}
      <b>npm run preview</b>) ON THE PC THAT HOSTS IT. EVERYTHING ELSE WORKS WITHOUT IT.
    </div>
  );
}

function SimSupGate({ children }: GateProps) {
  const perms = useMyPerms();
  const ready = useOps((s) => s.connected && !!s.pub);
  if (ready && perms?.simsup) return children;
  return <div className="screen amber needs">SIMSUP ONLY: JOIN A ROLE WITH THE SIMSUP PERMISSION (ROLE BUTTON IN THE TOP BAR) ON A DEV-SERVER PAGE.</div>;
}

function KrpcGate({ what, children }: GateProps) {
  return useLinkState(KRPC) === "open" ? children : <NeedsKrpc what={what} />;
}
