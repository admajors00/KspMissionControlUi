import type { MissionEvent } from "../../shared/ops/protocol";
import { fmtElapsed } from "../ui/format";

/** The mission log, newest first, timed from the mission start. */
export function EventLog(props: { events: readonly MissionEvent[]; start: number | null }) {
  const start = props.start ?? props.events[0]?.at ?? Date.now();
  return (
    <div className="ops-log" role="log" aria-label="Mission log">
      {[...props.events].reverse().map((e) => (
        <div key={e.id} className={`ops-log-row ${e.secret ? "secret" : ""}`}>
          <span className="dim">{fmtElapsed(e.at - start)}</span>
          <span className={`k-${e.kind}`}>{e.role ?? e.kind.toUpperCase()}</span>
          <span>
            {e.secret && "🔒 "}
            {e.text}
            {e.craft && <span className="dim"> · {e.craft}</span>}
          </span>
        </div>
      ))}
    </div>
  );
}
