import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { useSend, useService, useSignal } from "../../app/hooks";
import { CMD } from "../../core/api/keys";
import { action } from "../../core/api/protocol";
import { PushButton } from "../../ui/components";
import { fmtDist, fmtDuration, fmtNum, fmtUT } from "../../ui/format";
import { type BurnVector, apsides, planLegs, relativeInclination } from "./maneuver";
import { type Anchor, type AnchorContext, DV_RANGE, SLIDER_STEPS, TIME_RANGE, afterDelete, anchorTime, draftUT, expStep, fmtStep, hasRelativeNodes, maneuverDraft, nudge, periodAt, stepPosition, withDraft } from "./maneuverDraft";
import { useFlightPlan } from "./useFlightPlan";

const AXES: { label: string; i: 0 | 1 | 2 }[] = [
  { label: "PROGRADE", i: 2 },
  { label: "NORMAL", i: 1 },
  { label: "RADIAL", i: 0 },
];
const ANCHORS: Record<Anchor, string> = { ap: "APOAPSIS", pe: "PERIAPSIS", an: "ASCENDING NODE (TGT)", dn: "DESCENDING NODE (TGT)", t: "T + SECONDS", node: "NODE'S OWN TIME" };
const small = { minHeight: 0, padding: "2px 10px", flex: "0 0 auto" } as const;
/** Engraved under each step slider: its tenfold steps. */
const DV_MARKS = [0, 0.1, 1, 10, 100, 1000].map((v) => ({ pos: stepPosition(v, DV_RANGE), label: v >= 1000 ? "1k" : String(v) }));
const TIME_MARKS = [1, 10, 60, 600, 3600].map((v) => ({ pos: stepPosition(v, TIME_RANGE), label: fmtStep(v) }));

/** Draw up a maneuver node (new, or a change to one already uplinked), then list, edit and delete them. */
export function ManeuverPanel() {
  const send = useSend();
  const { canCommand } = useSignal();
  const plan = useFlightPlan();
  const drafts = useService(maneuverDraft);
  const d = useStore(drafts.store);
  const [dvPos, setDvPos] = useState(() => stepPosition(1, DV_RANGE));
  const [tPos, setTPos] = useState(() => stepPosition(10, TIME_RANGE));
  const dvStep = expStep(dvPos, DV_RANGE);
  const tStep = expStep(tPos, TIME_RANGE);
  const { now, nodes } = plan;

  const ctx: AnchorContext | undefined = now === undefined ? undefined : { now, tAp: plan.tAp, tPe: plan.tPe, orbit: plan.orbit, target: plan.target?.orbit };
  const crossing = !!ctx && hasRelativeNodes(ctx);
  const choose = (anchor: Anchor, tPlus = d.tPlus) => drafts.set({ anchor, tPlus, shift: 0, laps: 0, lapTime: 0, anchorUT: ctx && anchorTime(anchor, { tPlus, anchorUT: d.anchorUT }, ctx) });
  // Until there's telemetry to place it, the chosen anchor has no time: work it out once there is
  useEffect(() => {
    if (d.anchorUT === undefined && ctx) {
      const at = anchorTime(d.anchor, d, ctx);
      if (at !== undefined) drafts.set({ anchorUT: at });
    }
  });

  const ut = draftUT(d);
  const editing = d.editing === null ? undefined : nodes.find((n) => n.index === d.editing);
  const gone = d.editing !== null && !editing;
  // A whole orbit on (or back) keeps the burn at the same point of the orbit it's on
  const period = plan.orbit && now !== undefined ? periodAt(plan.orbit, nodes, d, now) : undefined;
  const lap = (by: 1 | -1) => period && drafts.set({ laps: d.laps + by, lapTime: d.lapTime + by * period });
  const orbitNo = period && ut !== undefined && now !== undefined && ut >= now ? 1 + Math.floor((ut - now) / period) : undefined;
  const setDv = (i: 0 | 1 | 2, v: number) => drafts.set({ dv: d.dv.map((x, j) => (j === i ? v : x)) as BurnVector });

  // What the burn would make of the orbit, after any earlier nodes
  const planned = withDraft(nodes, d);
  const leg = plan.orbit && now !== undefined && planned.draft ? planLegs(plan.orbit, planned.nodes, now).find((l) => l.ut === planned.draft!.ut) : undefined;
  const result = leg && plan.radius !== undefined ? apsides(leg.after, plan.radius) : undefined;
  const total = Math.hypot(...d.dv);
  const tgt = plan.target?.orbit;
  const plane = tgt && plan.orbit && leg ? ` · REL INC ${relativeInclination(plan.orbit, tgt).toFixed(2)}° → ${relativeInclination(leg.after, tgt).toFixed(2)}°` : "";

  const uplink = async () => {
    if (ut === undefined) return;
    const [rad, nrm, pro] = d.dv;
    if (d.editing === null) {
      if (await send(action(CMD.addNode, ut.toFixed(2), rad, nrm, pro))) drafts.reset();
    } else await send(action(CMD.updateNode, d.editing, ut.toFixed(2), rad, nrm, pro));
  };
  const remove = async (index: number) => {
    if (await send(action(CMD.removeNode, index))) drafts.set(afterDelete(d, index));
  };

  const anchors: Anchor[] = ["ap", "pe", ...(crossing || d.anchor === "an" || d.anchor === "dn" ? (["an", "dn"] as const) : []), "t", ...(d.editing !== null ? (["node"] as const) : [])];
  return (
    <div className="row" style={{ alignItems: "flex-start" }}>
      <div className="panel-body" style={{ flex: "1 1 360px" }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span className={d.editing === null ? "dim" : "warn"} style={{ flex: 1 }}>
            {d.editing === null ? "NEW NODE" : gone ? `NODE #${d.editing} IS GONE` : `EDITING NODE #${d.editing}`}
          </span>
          {d.editing !== null && (
            <button type="button" className="chip" onClick={() => drafts.reset()}>
              NEW NODE INSTEAD
            </button>
          )}
        </div>

        <div className="row">
          <label className="field">
            EXECUTE AT
            <select value={d.anchor} onChange={(e) => choose(e.target.value as Anchor)}>
              {anchors.map((a) => (
                <option key={a} value={a}>
                  {ANCHORS[a]}
                </option>
              ))}
            </select>
          </label>
          {d.anchor === "t" && (
            <label className="field">
              T + (S)
              <NumberInput value={d.tPlus} onChange={(v) => choose("t", v)} />
            </label>
          )}
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button type="button" className="pb" style={small} aria-label="Earlier" disabled={ut === undefined} onClick={() => drafts.set({ shift: d.shift - tStep })}>
            − {fmtStep(tStep)}
          </button>
          <button type="button" className="pb" style={small} aria-label="Later" disabled={ut === undefined} onClick={() => drafts.set({ shift: d.shift + tStep })}>
            + {fmtStep(tStep)}
          </button>
          <StepSlider label="TIME STEP" pos={tPos} onChange={setTPos} text={fmtStep(tStep)} marks={TIME_MARKS} />
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button type="button" className="pb" style={small} aria-label="Orbit earlier" title="The same point, one orbit earlier" disabled={!period || ut === undefined || now === undefined || ut - period < now} onClick={() => lap(-1)}>
            − ORBIT
          </button>
          <button type="button" className="pb" style={small} aria-label="Orbit later" title="The same point, one orbit later" disabled={!period} onClick={() => lap(1)}>
            + ORBIT
          </button>
          <span className="dim">{orbitNo === undefined ? (period ? "" : "NO WHOLE ORBITS (ESCAPE)") : orbitNo === 1 ? "ON THIS ORBIT" : `ON ORBIT ${orbitNo} FROM NOW`}</span>
        </div>
        <div className={ut !== undefined && now !== undefined && ut < now ? "warn" : "dim"}>
          {ut === undefined
            ? `NO TIME FOR ${ANCHORS[d.anchor]} YET`
            : `${fmtUT(ut)} · T− ${fmtDuration(now === undefined ? undefined : ut - now)}${d.shift || d.laps ? ` · ${d.anchor.toUpperCase()}${d.laps ? ` ${d.laps > 0 ? "+" : "−"}${Math.abs(d.laps)} ORBIT${Math.abs(d.laps) > 1 ? "S" : ""}` : ""}${d.shift ? ` ${d.shift > 0 ? "+" : "−"}${fmtStep(Math.abs(d.shift))}` : ""}` : ""}${now !== undefined && ut < now ? " · IN THE PAST" : ""}`}
        </div>

        {AXES.map(({ label, i }) => (
          <div key={label} style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
            <label className="field" style={{ flex: 1 }}>
              {label} m/s
              <NumberInput value={d.dv[i]} onChange={(v) => setDv(i, v)} />
            </label>
            <button type="button" className="pb" style={small} aria-label={`${label} minus`} disabled={dvStep === 0} onClick={() => setDv(i, nudge(d.dv[i], -dvStep))}>
              −
            </button>
            <button type="button" className="pb" style={small} aria-label={`${label} plus`} disabled={dvStep === 0} onClick={() => setDv(i, nudge(d.dv[i], dvStep))}>
              +
            </button>
          </div>
        ))}
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <StepSlider label="Δv STEP" pos={dvPos} onChange={setDvPos} text={`${dvStep} m/s`} marks={DV_MARKS} />
          <button type="button" className="chip" onClick={() => drafts.set({ dv: [0, 0, 0] })}>
            ZERO
          </button>
        </div>
        <div className="dim">
          Δv {fmtNum(total, 2)} m/s
          {result ? ` · RESULT AP ${result.ap === Infinity ? "ESCAPE" : fmtDist(result.ap).join(" ")} / PE ${fmtDist(result.pe).join(" ")}` : ""}
          {plane}
        </div>
        <PushButton
          label={d.editing === null ? "UPLINK NODE" : `UPDATE NODE #${d.editing}`}
          face="amber"
          onPress={uplink}
          disabled={!canCommand || ut === undefined || gone || (d.editing === null && total === 0)}
        />
      </div>
      <div className="screen" style={{ flex: "2 1 500px", minHeight: 150 }}>
        {nodes.length === 0 ? (
          <div className="dim">NO MANEUVER NODES</div>
        ) : (
          <NodeTable plan={plan} editing={d.editing} canCommand={canCommand} onEdit={(n) => drafts.edit(n.index, n)} onDelete={remove} />
        )}
      </div>
    </div>
  );
}

function NodeTable(props: {
  plan: ReturnType<typeof useFlightPlan>;
  editing: number | null;
  canCommand: boolean;
  onEdit: (n: ReturnType<typeof useFlightPlan>["nodes"][number]) => void;
  onDelete: (index: number) => void;
}) {
  const { now, nodes, orbit, radius } = props.plan;
  const legs = orbit && now !== undefined ? planLegs(orbit, nodes, now) : [];
  const btn = { minHeight: 0, padding: "2px 8px" };
  return (
    <table className="table">
      <thead>
        <tr>
          <th>#</th>
          <th>EXEC UT</th>
          <th>T-</th>
          <th>ΔV</th>
          <th>RESULT AP / PE</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {nodes.map((n) => {
          const leg = legs.find((l) => l.ut === n.ut);
          const r = leg && radius !== undefined ? apsides(leg.after, radius) : undefined;
          return (
            <tr key={n.index} className={n.index === props.editing ? "warn" : undefined}>
              <td>{n.index}</td>
              <td>{fmtUT(n.ut)}</td>
              <td>{fmtDuration(now !== undefined ? n.ut - now : undefined)}</td>
              <td>{fmtNum(Math.hypot(...n.dv), 1)}</td>
              <td>{r ? `${r.ap === Infinity ? "ESC" : fmtDist(r.ap).join("")} / ${fmtDist(r.pe).join("")}` : "----"}</td>
              <td style={{ whiteSpace: "nowrap" }}>
                <button type="button" className="pb" style={btn} onClick={() => props.onEdit(n)}>
                  EDIT
                </button>{" "}
                <button type="button" className="pb red-face" style={btn} disabled={!props.canCommand} onClick={() => props.onDelete(n.index)}>
                  DEL
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}


/** A step slider, its value growing exponentially along it (see expStep): a fader in a slot over an engraved scale. */
function StepSlider(props: { label: string; pos: number; onChange: (pos: number) => void; text: string; marks: { pos: number; label: string }[] }) {
  return (
    <label className="field step-slider" style={{ flex: 1 }}>
      <span className="step-head">
        {props.label}
        <span className="step-readout">{props.text}</span>
      </span>
      <input type="range" min={0} max={SLIDER_STEPS} step={1} value={props.pos} onChange={(e) => props.onChange(Number(e.target.value))} />
      <span className="step-scale" aria-hidden="true">
        {props.marks.map((m) => (
          <span key={m.label} style={{ left: `calc(9px + (100% - 18px) * ${m.pos / SLIDER_STEPS})` }}>{m.label}</span>
        ))}
      </span>
    </label>
  );
}

/** A number box that lets a half-typed number ("-", "1.") stand, and follows changes made elsewhere. */
function NumberInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (Number(text) !== value) setText(String(value));
    // only when the value changes from outside (a step button, another node)
  }, [value]);
  return (
    <input
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const v = Number(e.target.value);
        if (e.target.value.trim() !== "" && Number.isFinite(v)) onChange(v);
      }}
    />
  );
}
