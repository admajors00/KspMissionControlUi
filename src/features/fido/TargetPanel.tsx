import { useCallback, useEffect, useState } from "react";
import { useStore } from "zustand";
import { useLinkState, useNamedTelemetry, useNumbers, useSend, useService, useServices, useSession, useSignal } from "../../app/hooks";
import { CMD, K } from "../../core/api/keys";
import { KRPC } from "../../core/links/ids";
import type { TargetInfo } from "../../core/links/types";
import { KV, PushButton } from "../../ui/components";
import { fmtDist, fmtDuration, fmtNum } from "../../ui/format";
import { planLegs, relativeInclination } from "./maneuver";
import { maneuverDraft, withDraft } from "./maneuverDraft";
import { closestApproach, relativeVelocity } from "./rendezvous";
import { useFlightPlan } from "./useFlightPlan";

const signed = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}`;

/** Target name, range and relative speed; with both in orbit round one body, the approach and the planes' angle. */
export function TargetPanel() {
  const send = useSend();
  const { canCommand } = useSignal();
  const { session, commands } = useServices();
  const { name } = useNamedTelemetry({ name: K.tarName });
  const { range, relVel } = useNumbers({ range: K.tarDistance, relVel: K.tarRelVel });
  const tarName = typeof name === "string" ? name : undefined;
  const plan = useFlightPlan();
  const draft = useStore(useService(maneuverDraft).store);
  const [targets, setTargets] = useState<TargetInfo[]>([]);
  const [busy, setBusy] = useState(false);
  // Reload the list when a link comes or goes (kRPC adds craft), and each time the list is opened.
  const gen = useSession((s) => s.gen);
  const links = useSession((s) => s.links);
  const krpcLink = useLinkState(KRPC);
  const refresh = useCallback(() => {
    void (session.targets()?.listTargets() ?? Promise.resolve([])).then(setTargets, () => setTargets([]));
  }, [session]);
  useEffect(refresh, [refresh, gen, links, krpcLink]);
  const current = targets.find((t) => t.name === tarName);

  // Worked out from both orbits when they go round the same body
  const { now, orbit } = plan;
  const tOrbit = plan.target?.orbit;
  const rel = orbit && tOrbit && now !== undefined ? relativeVelocity(orbit, tOrbit, now) : undefined;
  const meeting = plan.inOrbit && plan.target?.inOrbit && orbit && tOrbit && now !== undefined;
  // along the planned nodes, as the 3D map has them
  const approach = meeting ? closestApproach(orbit, planLegs(orbit, withDraft(plan.nodes, draft).nodes, now), tOrbit, now) : undefined;
  const axis = (label: string, i: number): [string, string, string] => [label, rel ? signed(rel[i]) : "----", "m/s"];
  const vessels = targets.filter((t) => t.kind === "vessel");
  const bodies = targets.filter((t) => t.kind === "body");
  const pick = async (id: string) => {
    const t = targets.find((x) => x.id === id);
    if (!t) return;
    setBusy(true);
    await commands.setTarget(t);
    setBusy(false);
  };
  return (
    <>
      <label className="field">
        SET TARGET
        <select value={current?.id ?? ""} disabled={!canCommand || busy || targets.length === 0} onFocus={refresh} onChange={(e) => void pick(e.target.value)}>
          <option value="">{targets.length === 0 ? "NO TARGETS (NO LINK)" : tarName && !current ? tarName.toUpperCase() : "— CHOOSE —"}</option>
          {vessels.length > 0 && (
            <optgroup label="VESSELS">
              {vessels.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name.toUpperCase()}
                  {t.detail ? ` (${t.detail.toUpperCase()})` : ""}
                </option>
              ))}
            </optgroup>
          )}
          {bodies.length > 0 && (
            <optgroup label={krpcLink === "open" ? "BODIES" : "BODIES (VESSELS NEED KRPC)"}>
              {bodies.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name.toUpperCase()}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      <div className="screen">
        <KV
          rows={[
            ["TGT", tarName?.toUpperCase() ?? "NONE"],
            ["RANGE", fmtDist(range).join(" ")],
            ["REL VEL", fmtNum(rel ? Math.hypot(...rel) : relVel, 1), "m/s"],
            axis("X RADIAL", 0),
            axis("Y NORMAL", 1),
            axis("Z PROGRADE", 2),
            ...(meeting
              ? ([
                  ["CLOSEST", fmtDist(approach?.distance).join(" ")],
                  ["TIME TO CA", fmtDuration(approach && approach.ut - now)],
                  ["REL INC", fmtNum(relativeInclination(orbit, tOrbit), 2), "°"],
                ] as [string, string, string?][])
              : []),
          ]}
        />
      </div>
      <PushButton label="CLEAR TARGET" onPress={() => send(CMD.clearTarget)} disabled={!canCommand || !tarName} />
    </>
  );
}
