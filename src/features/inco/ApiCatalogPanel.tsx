import { useMemo, useState } from "react";
import { useApiCatalog, useLinkState, useServices, useTelemetry } from "../../app/hooks";
import type { TelemetryValue } from "../../core/api/protocol";
import { TELEMACHUS } from "../../core/links/ids";
import { PushButton } from "../../ui/components";

/** Every Telemachus key (`a.api`); the operator can watch any read key live. */
export function ApiCatalogPanel() {
  const link = useLinkState(TELEMACHUS);
  const { catalog } = useServices();
  const api = useApiCatalog();
  const [q, setQ] = useState("");
  const [watch, setWatch] = useState<string[]>([]);
  const filtered = useMemo(() => {
    const s = q.toLowerCase();
    return api.filter((e) => !s || e.apistring.toLowerCase().includes(s) || e.name?.toLowerCase().includes(s)).slice(0, 200);
  }, [api, q]);
  return (
    <div className="row u-align-items-flex-start">
      <div className="panel-body u-flex-2_1_520px">
        <div className="row">
          <label className="field u-flex-3">
            FILTER ({api.length} KEYS)
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. orbit, v.alt, mj." />
          </label>
          <div className="u-flex-1 u-display-flex u-align-items-flex-end">
            <PushButton label="RELOAD a.api" onPress={() => catalog.load()} disabled={link !== "open"} />
          </div>
        </div>
        <div className="screen u-max-height-300px u-overflow-auto u-font-size-16px">
          <table className="table">
            <thead>
              <tr>
                <th>KEY</th>
                <th className="u-text-align-left">DESCRIPTION</th>
                <th>UNITS</th>
                <th>TYPE</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => (
                <tr
                  key={e.apistring}
                  style={{ cursor: e.isAction ? "default" : "pointer" }}
                  onClick={() => !e.isAction && setWatch((w) => (w.includes(e.apistring) ? w : [...w, e.apistring].slice(-12)))}
                  title={e.isAction ? "Action — send from the CAPCOM command line" : "Click to watch live"}
                >
                  <td>{e.apistring}</td>
                  <td className="dim u-text-align-left">
                    {e.name}
                  </td>
                  <td className="dim">{e.units}</td>
                  <td className={e.isAction ? "warn" : ""}>{e.isAction ? "CMD" : "TLM"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="u-flex-1_1_320px">
        <Watch keys={watch} onRemove={(k) => setWatch((w) => w.filter((x) => x !== k))} />
      </div>
    </div>
  );
}

function Watch({ keys, onRemove }: { keys: string[]; onRemove: (k: string) => void }) {
  const vals = useTelemetry(keys);
  const show = (v: TelemetryValue | undefined) => {
    if (v === undefined) return "----";
    if (typeof v === "number") return Math.abs(v) > 1e5 || Number.isInteger(v) ? String(v) : v.toFixed(4);
    const s = JSON.stringify(v);
    return s.length > 40 ? s.slice(0, 40) + "…" : s;
  };
  return (
    <div className="screen u-min-height-120px">
      <div className="dim">WATCH LIST — CLICK A TLM ROW</div>
      {keys.map((k, i) => (
        <div key={k} className="u-display-flex u-justify-content-space-between u-gap-8px">
          <button onClick={() => onRemove(k)} className="u-background-none u-border-none u-color-var--red u-cursor-pointer" aria-label={`Remove ${k}`}>
            ✕
          </button>
          <span className="u-flex-1">{k}</span>
          <span>{show(vals[i])}</span>
        </div>
      ))}
    </div>
  );
}
