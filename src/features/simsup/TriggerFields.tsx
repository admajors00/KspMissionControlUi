import type { EventTrigger } from "../../../shared/ops/protocol";
import type { TriggerDraft } from "./trigger";

const EVENTS: { value: EventTrigger["type"]; label: string }[] = [
  { value: "orbit", label: "REACHING ORBIT" },
  { value: "firstBurnAfterOrbit", label: "FIRST BURN AFTER ORBIT" },
  { value: "altitudeBelow", label: "ALTITUDE BELOW" },
  { value: "altitudeAbove", label: "ALTITUDE ABOVE" },
  { value: "soi", label: "ENTERING SOI OF" },
  { value: "landed", label: "LANDING" },
];

/** When a fault starts: now, at a mission time, at random in a window, or on an event. */
export function TriggerFields({ value, onChange }: { value: TriggerDraft; onChange: (v: TriggerDraft) => void }) {
  const { kind, event } = value;
  const set = (p: Partial<TriggerDraft>) => onChange({ ...value, ...p });
  return (
    <>
      <label className="field" style={{ minWidth: 170 }}>
        WHEN
        <select value={kind} onChange={(e) => set({ kind: e.target.value as TriggerDraft["kind"] })}>
          <option value="now">NOW</option>
          <option value="met">AT MISSION TIME</option>
          <option value="random">RANDOM IN A WINDOW</option>
          <option value="event">ON AN EVENT</option>
        </select>
      </label>
      {kind === "met" && (
        <label className="field">
          MET (S)
          <input value={value.met} onChange={(e) => set({ met: e.target.value })} />
        </label>
      )}
      {kind === "random" && (
        <>
          <label className="field">
            FROM MET (S)
            <input value={value.from} onChange={(e) => set({ from: e.target.value })} />
          </label>
          <label className="field">
            TO MET (S)
            <input value={value.to} onChange={(e) => set({ to: e.target.value })} />
          </label>
        </>
      )}
      {kind === "event" && (
        <>
          <label className="field" style={{ minWidth: 200 }}>
            EVENT
            <select value={event} onChange={(e) => set({ event: e.target.value as TriggerDraft["event"] })}>
              {EVENTS.map((x) => (
                <option key={x.value} value={x.value}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
          {(event === "altitudeBelow" || event === "altitudeAbove" || event === "soi") && (
            <label className="field">
              {event === "soi" ? "BODY" : "METRES"}
              <input value={value.arg} onChange={(e) => set({ arg: e.target.value })} placeholder={event === "soi" ? "Mun" : "10000"} />
            </label>
          )}
        </>
      )}
    </>
  );
}
