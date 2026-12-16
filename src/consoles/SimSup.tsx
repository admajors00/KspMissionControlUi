import { useEffect, useMemo, useState } from "react";
import type { ArmSpec, EventTrigger, FaultView, TriggerSpec } from "../../shared/ops/protocol";
import { partLabel } from "../../shared/parts/types";
import { opsDifficulty, simArm, simCancel, simCascade, simClear, simConnect, simParts, simPublish, useMyPerms, useOps } from "../state/ops";
import { useMC } from "../state/store";
import { Panel, PushButton } from "../ui/components";
import { EventLog, download, eventsCsv } from "./Mission";

/** Stable empty list for store selectors (a new [] each time would re-render forever). */
const EMPTY: never[] = [];

/**
 * SIMSUP — the simulation supervisor's hidden console: arms faults on any craft (now, at a mission time, at a
 * random time in a window, or on an event), watches them play out, and publishes the debrief. Every SimSup panel
 * needs a role with the SimSup permission.
 */
export function SimSupGate(props: { children: React.ReactNode }) {
  const perms = useMyPerms();
  const connected = useOps((s) => s.connected);
  if (!connected || !perms?.simsup) return <div className="screen amber">SIMSUP ONLY: JOIN A ROLE WITH THE SIMSUP PERMISSION (ROLE BUTTON IN THE TOP BAR) ON A DEV-SERVER PAGE.</div>;
  return <>{props.children}</>;
}

export function EnginePanel() {
  const pub = useOps((s) => s.pub)!;
  const sim = useOps((s) => s.sim);
  const krpc = useMC((s) => s.krpc);
  const [addr, setAddr] = useState("localhost");
  const [port, setPort] = useState(String(krpc.port || 50001));
  const eng = pub.engine;
  return (
    <Panel title="FAULT ENGINE" className="span-4" hazard>
      <div className={`screen ${eng.state === "ready" ? "" : "amber"}`}>
        {eng.state === "ready" ? `CONNECTED TO KRPC AT ${eng.address}` : eng.state === "connecting" ? `CONNECTING TO ${eng.address}…` : eng.state === "error" ? `ERROR: ${eng.message?.toUpperCase()}` : "NOT CONNECTED"}
      </div>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          simConnect(addr.trim() || "localhost", Number(port) || 50001);
        }}
      >
        <label className="field" style={{ flex: 3 }}>
          KRPC HOST (FROM THE DEV SERVER)
          <input value={addr} onChange={(e) => setAddr(e.target.value)} />
        </label>
        <label className="field" style={{ flex: 1 }}>
          PORT
          <input value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))} />
        </label>
        <button className="pb amber-face" type="submit">CONNECT</button>
      </form>
      <p className="dim" style={{ fontSize: 11, margin: 0 }}>
        THE ENGINE RUNS IN THE DEV SERVER WITH ITS OWN KRPC CONNECTION ("MISSION CONTROL FAULT ENGINE"). "LOCALHOST" WHEN KSP RUNS ON THE SAME PC.
      </p>
      <div className="row" style={{ marginTop: 8, flexWrap: "wrap" }}>
        <PushButton label="EASY" lit={pub.difficulty === "easy"} onPress={() => opsDifficulty("easy")} title="Switchboards show each bank's and tank's level" />
        <PushButton label="HARD" lit={pub.difficulty === "hard"} tone="amber" onPress={() => opsDifficulty("hard")} title="Switchboards show only craft totals: faults found by isolation tests" />
        <PushButton label="BROWNOUT CASCADE" lit={!!sim?.cascade} tone="amber" onPress={() => simCascade(!sim?.cascade)} title="On a craft with an active fault, charge under 10% shuts down its reaction wheels until it's back over 25%" />
        <PushButton label={pub.debriefPublished ? "HIDE DEBRIEF" : "PUBLISH DEBRIEF"} lit={pub.debriefPublished} tone="red" onPress={() => simPublish(!pub.debriefPublished)} title="Show the fault timeline to everyone" />
      </div>
    </Panel>
  );
}

const EVENTS: { value: EventTrigger["type"]; label: string }[] = [
  { value: "orbit", label: "REACHING ORBIT" },
  { value: "firstBurnAfterOrbit", label: "FIRST BURN AFTER ORBIT" },
  { value: "altitudeBelow", label: "ALTITUDE BELOW" },
  { value: "altitudeAbove", label: "ALTITUDE ABOVE" },
  { value: "soi", label: "ENTERING SOI OF" },
  { value: "landed", label: "LANDING" },
];

export function ArmPanel() {
  const sim = useOps((s) => s.sim);
  const simPartsMap = useOps((s) => s.simParts);
  const engineReady = useOps((s) => s.pub?.engine.state === "ready");
  const [craftId, setCraftId] = useState("");
  const [scenario, setScenario] = useState("random");
  const [params, setParams] = useState<Record<string, string>>({});
  const [trig, setTrig] = useState<TriggerSpec["kind"]>("now");
  const [met, setMet] = useState("120");
  const [from, setFrom] = useState("60");
  const [to, setTo] = useState("600");
  const [ev, setEv] = useState<EventTrigger["type"]>("orbit");
  const [evArg, setEvArg] = useState("10000");

  const craft = sim?.craft ?? [];
  useEffect(() => {
    if (!craftId && craft.length) setCraftId(craft[0].id);
  }, [craft, craftId]);
  const sel = craft.find((c) => c.id === craftId);
  // Unloaded craft have no parts in kRPC; re-read when the craft loads (or unloads).
  const unloaded = sel?.loaded === false;
  useEffect(() => {
    if (craftId && engineReady) simParts(craftId);
  }, [craftId, engineReady, unloaded]);
  const info = sim?.scenarios.find((s) => s.id === scenario);
  const cp = simPartsMap[craftId];
  const fits = useMemo(() => new Set((sim?.scenarios ?? []).filter((s) => !s.params.some((p) => p.kind === "part") || (cp?.candidates[s.id]?.length ?? 0) > 0).map((s) => s.id)), [sim, cp]);
  // While the craft is unloaded nothing can be checked: allow arming; the engine picks parts once it loads.
  const blocked = (id: string) => !!cp && !unloaded && !fits.has(id);
  useEffect(() => setParams({}), [scenario, craftId]);

  const trigger = (): TriggerSpec => {
    switch (trig) {
      case "now":
        return { kind: "now" };
      case "met":
        return { kind: "met", met: Number(met) || 0 };
      case "random":
        return { kind: "random", from: Number(from) || 0, to: Number(to) || 0 };
      case "event": {
        const n = Number(evArg) || 0;
        const event: EventTrigger =
          ev === "altitudeBelow" ? { type: ev, meters: n } : ev === "altitudeAbove" ? { type: ev, meters: n } : ev === "soi" ? { type: "soi", body: evArg.trim() || "Mun" } : { type: ev };
        return { kind: "event", event };
      }
    }
  };
  const arm = () => {
    const c = craft.find((x) => x.id === craftId);
    if (!c) return;
    const p: ArmSpec["params"] = {};
    for (const def of info?.params ?? []) {
      const v = params[def.key] ?? (def.default !== undefined ? String(def.default) : "");
      if (v === "") continue;
      p[def.key] = def.kind === "number" ? Number(v) : v;
    }
    simArm({ scenario, craftId: c.id, craftName: c.name, params: p, trigger: trigger() });
  };

  return (
    <Panel title="ARM A FAULT" className="span-8">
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
            <label className="field" style={{ minWidth: 170 }}>
              WHEN
              <select value={trig} onChange={(e) => setTrig(e.target.value as TriggerSpec["kind"])}>
                <option value="now">NOW</option>
                <option value="met">AT MISSION TIME</option>
                <option value="random">RANDOM IN A WINDOW</option>
                <option value="event">ON AN EVENT</option>
              </select>
            </label>
            {trig === "met" && (
              <label className="field">
                MET (S)
                <input value={met} onChange={(e) => setMet(e.target.value)} />
              </label>
            )}
            {trig === "random" && (
              <>
                <label className="field">
                  FROM MET (S)
                  <input value={from} onChange={(e) => setFrom(e.target.value)} />
                </label>
                <label className="field">
                  TO MET (S)
                  <input value={to} onChange={(e) => setTo(e.target.value)} />
                </label>
              </>
            )}
            {trig === "event" && (
              <>
                <label className="field" style={{ minWidth: 200 }}>
                  EVENT
                  <select value={ev} onChange={(e) => setEv(e.target.value as EventTrigger["type"])}>
                    {EVENTS.map((x) => (
                      <option key={x.value} value={x.value}>
                        {x.label}
                      </option>
                    ))}
                  </select>
                </label>
                {(ev === "altitudeBelow" || ev === "altitudeAbove" || ev === "soi") && (
                  <label className="field">
                    {ev === "soi" ? "BODY" : "METRES"}
                    <input value={evArg} onChange={(e) => setEvArg(e.target.value)} placeholder={ev === "soi" ? "Mun" : "10000"} />
                  </label>
                )}
              </>
            )}
            <button className="pb red-face" onClick={arm} disabled={!craftId}>
              ARM
            </button>
          </div>
          <p className="dim" style={{ fontSize: 11, margin: 0 }}>
            MISSION TIMES ARE THE TARGET CRAFT'S MET. LEAKS AND SHORTS NEED AN FTE-1 DRAIN VALVE ON THE BANK OR TANK (TAG BANKS AND TANKS IN THE EDITOR SO EVERYONE CAN NAME THEM).
          </p>
        </>
      )}
    </Panel>
  );
}

const ago = (a?: number, b?: number) => (a && b ? `+${Math.round((a - b) / 1000)}s` : "—");

function FaultRow({ f }: { f: FaultView }) {
  const live = f.phase === "armed" || f.phase === "active" || f.phase === "isolated";
  return (
    <div className="sim-fault">
      <div>
        <span className={`phase ${f.phase}`}>{f.phase.toUpperCase()}</span> {f.id} · <b>{f.title}</b> · {f.craftName}
        {f.target && <> · {f.target}</>}
        {f.firesAtMet !== undefined && f.phase === "armed" && <span className="dim"> · FIRES AT MET {Math.round(f.firesAtMet)}s</span>}
        {f.note && <div className="dim">{f.note}</div>}
      </div>
      <div className="row">
        {(f.phase === "active" || f.phase === "isolated") && <PushButton label="CLEAR (REPAIRED)" tone="green" onPress={() => simClear(f.id)} />}
        {live && <PushButton label="CANCEL" onPress={() => simCancel(f.id)} />}
      </div>
      <div className="sim-times">
        STARTED {f.startedAt ? new Date(f.startedAt).toLocaleTimeString() : "—"}
        {f.startedMet !== undefined && ` (MET ${Math.round(f.startedMet)}s)`} · FIRST REPORT {ago(f.firstReportAt, f.startedAt)} · FIRST ACTION {ago(f.firstActionAt, f.startedAt)} · ISOLATED{" "}
        {ago(f.isolatedAt, f.startedAt)} · CLEARED {ago(f.clearedAt, f.startedAt)}
      </div>
    </div>
  );
}

export function FaultsPanel() {
  const faults = useOps((s) => s.sim?.faults ?? EMPTY);
  return (
    <Panel title="FAULTS" className="span-12">
      {faults.length === 0 ? (
        <div className="screen dim">NO FAULTS ARMED.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {[...faults].reverse().map((f) => (
            <FaultRow key={f.id} f={f} />
          ))}
        </div>
      )}
    </Panel>
  );
}

export function DebriefPanel() {
  const events = useOps((s) => s.sim?.events ?? EMPTY);
  const start = useOps((s) => s.pub?.missionStart ?? null);
  const faults = useOps((s) => s.sim?.faults ?? EMPTY);
  return (
    <Panel title="FULL LOG (SIMSUP)" className="span-12">
      <EventLog events={events} start={start} />
      <div className="row" style={{ marginTop: 6 }}>
        <PushButton label="EXPORT LOG CSV" onPress={() => download(`simsup-log-${Date.now()}.csv`, eventsCsv(events))} />
        <PushButton label="EXPORT FAULTS JSON" onPress={() => download(`faults-${Date.now()}.json`, JSON.stringify(faults, null, 2), "application/json")} />
      </div>
    </Panel>
  );
}
