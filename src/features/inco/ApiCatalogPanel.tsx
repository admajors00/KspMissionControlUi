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
    <div className="row" style={{ alignItems: "flex-start" }}>
      <div style={{ flex: "2 1 520px" }} className="panel-body">
        <div className="row">
          <label className="field" style={{ flex: 3 }}>
            FILTER ({api.length} KEYS)
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. orbit, v.alt, mj." />
          </label>
          <div style={{ flex: 1, display: "flex", alignItems: "flex-end" }}>
            <PushButton label="RELOAD a.api" onPress={() => catalog.load()} disabled={link !== "open"} />
          </div>
        </div>
        <div className="screen" style={{ maxHeight: 300, overflow: "auto", fontSize: 16 }}>
          <table className="table">
            <thead>
              <tr>
                <th>KEY</th>
                <th style={{ textAlign: "left" }}>DESCRIPTION</th>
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
                  <td style={{ textAlign: "left" }} className="dim">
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
      <div style={{ flex: "1 1 320px" }}>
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
    <div className="screen" style={{ minHeight: 120 }}>
      <div className="dim">WATCH LIST — CLICK A TLM ROW</div>
      {keys.map((k, i) => (
        <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <button onClick={() => onRemove(k)} style={{ background: "none", border: "none", color: "var(--red)", cursor: "pointer" }} aria-label={`Remove ${k}`}>
            ✕
          </button>
          <span style={{ flex: 1 }}>{k}</span>
          <span>{show(vals[i])}</span>
        </div>
      ))}
    </div>
  );
}
