import { useEffect, useMemo, useState } from "react";
import type { ArmSpec } from "../../../shared/ops/protocol";
import { partLabel } from "../../../shared/parts/types";
import { useOps, useServices } from "../../app/hooks";
import { NEW_TRIGGER, toTrigger } from "./trigger";
import { TriggerFields } from "./TriggerFields";

/** Stable empty list for store selectors (a new [] each time would re-render forever). */
const EMPTY: never[] = [];

/** Pick a craft, a fault, a part and a trigger. */
export function ArmPanel() {
  const sim = useOps((s) => s.sim);
  const simPartsMap = useOps((s) => s.simParts);
  const engineReady = useOps((s) => s.pub?.engine.state === "ready");
  const [craftId, setCraftId] = useState("");
  const [scenario, setScenario] = useState("random");
  const [params, setParams] = useState<Record<string, string>>({});
  const [trigger, setTrigger] = useState(NEW_TRIGGER);
  const { ops } = useServices();

  const craft = sim?.craft ?? EMPTY;
  useEffect(() => {
    if (!craftId && craft.length) setCraftId(craft[0].id);
  }, [craft, craftId]);
  const sel = craft.find((c) => c.id === craftId);
  // Unloaded craft have no parts in kRPC; re-read when the craft loads (or unloads).
  const unloaded = sel?.loaded === false;
  useEffect(() => {
    if (craftId && engineReady) ops.send({ t: "sim.parts", craftId });
  }, [ops, craftId, engineReady, unloaded]);
  const info = sim?.scenarios.find((s) => s.id === scenario);
  const cp = simPartsMap[craftId];
  const fits = useMemo(() => new Set((sim?.scenarios ?? []).filter((s) => !s.params.some((p) => p.kind === "part") || (cp?.candidates[s.id]?.length ?? 0) > 0).map((s) => s.id)), [sim, cp]);
  // While the craft is unloaded nothing can be checked: allow arming; the engine picks parts once it loads.
  const blocked = (id: string) => !!cp && !unloaded && !fits.has(id);
  useEffect(() => setParams({}), [scenario, craftId]);

  const arm = () => {
    const c = craft.find((x) => x.id === craftId);
    if (!c) return;
    const p: ArmSpec["params"] = {};
    for (const def of info?.params ?? []) {
      const v = params[def.key] ?? (def.default !== undefined ? String(def.default) : "");
      if (v === "") continue;
      p[def.key] = def.kind === "number" ? Number(v) : v;
    }
    ops.send({ t: "sim.arm", spec: { scenario, craftId: c.id, craftName: c.name, params: p, trigger: toTrigger(trigger) } });
  };

  return (
    <>
      {!engineReady ? (
        <div className="screen amber">CONNECT THE FAULT ENGINE TO KRPC FIRST.</div>
      ) : (
        <>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <label className="field" style={{ flex: 1, minWidth: 180 }}>
              CRAFT
              <select value={craftId} onChange={(e) => setCraftId(e.target.value)}>
                {craft.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.active ? " (ACTIVE)" : c.loaded === false ? " (NOT LOADED)" : " (LOADED)"}
                  </option>
                ))}
              </select>
            </label>
            <label className="field" style={{ flex: 2, minWidth: 220 }}>
              SCENARIO
              <select value={scenario} onChange={(e) => setScenario(e.target.value)}>
                <option value="random">RANDOM (ANY THAT FITS THIS CRAFT)</option>
                {(sim?.scenarios ?? []).map((s) => (
                  <option key={s.id} value={s.id} disabled={blocked(s.id)}>
                    {s.title.toUpperCase()} · {s.system.toUpperCase()}
                    {blocked(s.id) ? ` (NO SUITABLE PART${s.requires ? `: NEEDS ${s.requires.toUpperCase()}` : ""})` : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {unloaded && (
            <div className="screen amber" style={{ fontSize: 12, lineHeight: 1.4 }}>
              {sel?.name.toUpperCase()} IS NOT LOADED: KSP ONLY KEEPS PARTS IN MEMORY FOR THE ACTIVE CRAFT AND CRAFT WITHIN ~2.5 KM OF IT, SO NO PARTS CAN BE
              LISTED OR FAULTED RIGHT NOW. YOU CAN STILL ARM A FAULT WITH A RANDOM PART: IT WAITS UNTIL THE CRAFT LOADS.
            </div>
          )}
          {info && (
            <div className="screen" style={{ fontSize: 12, lineHeight: 1.4 }}>
              <div>{info.summary}</div>
              <div className="dim">TEAM SEES: {info.symptoms}</div>
              <div className="dim">WAYS OUT: {info.fixes}</div>
              <div className="dim">WHO: {info.roles.join(", ")}{info.requires ? ` · NEEDS: ${info.requires}` : ""}</div>
            </div>
          )}
          <div className="row" style={{ flexWrap: "wrap" }}>
            {info?.params.map((def) =>
              def.kind === "part" ? (
                <label key={def.key} className="field" style={{ flex: 2, minWidth: 200 }}>
                  {def.label}
                  <select value={params[def.key] ?? ""} onChange={(e) => setParams({ ...params, [def.key]: e.target.value })}>
                    <option value="">RANDOM PART</option>
                    {(cp?.parts ?? [])
                      .filter((p) => cp?.candidates[info.id]?.includes(p.id))
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {partLabel(p)} — {p.title}
                        </option>
                      ))}
                  </select>
                </label>
              ) : (
                <label key={def.key} className="field" style={{ flex: 1, minWidth: 120 }}>
                  {def.label}
                  <input value={params[def.key] ?? String(def.default ?? "")} onChange={(e) => setParams({ ...params, [def.key]: e.target.value })} />
                </label>
              ),
            )}
          </div>
          <div className="row" style={{ flexWrap: "wrap", alignItems: "flex-end" }}>
            <TriggerFields value={trigger} onChange={setTrigger} />
            <button className="pb red-face" onClick={arm} disabled={!craftId}>
              ARM
            </button>
          </div>
          <p className="dim" style={{ fontSize: 11, margin: 0 }}>
            MISSION TIMES ARE THE TARGET CRAFT'S MET. LEAKS AND SHORTS NEED AN FTE-1 DRAIN VALVE ON THE BANK OR TANK (TAG BANKS AND TANKS IN THE EDITOR SO EVERYONE CAN NAME THEM).
          </p>
        </>
      )}
    </>
  );
}
