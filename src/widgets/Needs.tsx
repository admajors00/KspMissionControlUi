import { useLinkState, useSession } from "../app/hooks";
import { modTitle } from "../core/api/mods";
import { KRPC } from "../core/links/ids";

/**
 * Why something can't be shown: one wording for every module that needs kRPC or a mod, whether the layout gates it
 * (layout/gates.tsx) or it shows the rest of itself and only this part is missing.
 */
export function NeedsKrpc({ what, detail }: { what: string; detail?: string }) {
  const on = useSession((s) => !!s.links[KRPC]);
  const state = useLinkState(KRPC);
  return (
    <div className="screen amber needs">
      {on ? `${what}: WAITING FOR THE KRPC LINK (${state.toUpperCase()}).` : `${what} NEEDS KRPC. TURN IT ON UNDER LINK.`}
      {detail && <div className="dim">{detail}</div>}
    </div>
  );
}

export function NeedsMod({ what, mod }: { what: string; mod: string }) {
  return <div className="screen amber needs">{`${what} NEEDS ${modTitle(mod)}: TELEMACHUS DOESN'T REPORT IT INSTALLED (a.mods).`}</div>;
}
