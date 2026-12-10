import { useEffect, useMemo, useState } from "react";
import { K } from "../api/keys";
import { SIGNAL_TEXT, TelemetryValue, asNumber } from "../api/protocol";
import { getClient, setRate, useMC, useSignal, useTelemetry } from "../state/store";
import { KV, Lamp, Panel, PushButton } from "../ui/components";
import { fmtNum } from "../ui/format";
import { StationGrid } from "../ui/layout";

interface ApiEntry {
  apistring: string;
  name: string;
  units?: string;
  plotable?: boolean;
  isAction?: boolean;
  category?: string;
}

export function IncoConsole() {
  const link = useMC((s) => s.link);
  const rate = useMC((s) => s.rate);
  const hostPort = useMC((s) => s.hostPort);
  const unknown = useMC((s) => s.unknown);
  const errors = useMC((s) => s.errors);
  const { code } = useSignal();
  const [version, mods, phys, cConn, cSig, cCtl, cDelay] = useTelemetry([K.version, K.mods, K.physicsMode, K.commConnected, K.commSignal, K.commControl, K.commDelay]);
  const modList = mods && typeof mods === "object" && !Array.isArray(mods) ? Object.entries(mods) : [];
  return (
    <StationGrid station="inco">
      <Panel title="DATA LINK" className="span-4">
        <div className="screen">
          <KV
            rows={[
              ["GROUND STN", hostPort],
              ["CARRIER", link.toUpperCase()],
              ["SIGNAL", SIGNAL_TEXT[code] ?? String(code)],
              ["TELEMACHUS", typeof version === "string" ? version : "----"],
              ["PHYSICS", typeof phys === "string" ? phys.toUpperCase() : "----"],
              ["SUBSCRIBED", String(getClient()?.subscribedKeys().length ?? 0), "keys"],
            ]}
          />
        </div>
        <label className="field">
          DOWNLINK RATE: {rate} MS ({fmtNum(1000 / rate, 1)} HZ)
          <input type="range" min={100} max={2000} step={50} value={rate} onChange={(e) => setRate(Number(e.target.value))} />
        </label>
      </Panel>

      <Panel title="COMMNET" className="span-4">
        <div className="annunciators">
          <Lamp label="CONNECTED" on={cConn === true} color="green" />
          <Lamp label="NO CONTROL" on={cCtl === "None" || cCtl === "none"} color="red" />
        </div>
        <div className="screen">
          <KV
            rows={[
              ["SIGNAL STR", fmtNum((asNumber(cSig) ?? NaN) * 100, 0), "%"],
              ["CONTROL", typeof cCtl === "string" ? cCtl.toUpperCase() : "----"],
              ["DELAY", fmtNum(asNumber(cDelay), 2), "s"],
            ]}
          />
        </div>
      </Panel>

      <Panel title="INSTALLED MODS (a.mods)" className="span-4">
        <div className="annunciators">
          {modList.length === 0 && <div className="dim">NO DATA</div>}
          {modList.map(([m, on]) => (
            <Lamp key={m} label={m.toUpperCase()} on={on === true} color="green" />
          ))}
        </div>
        {(unknown.length > 0 || Object.keys(errors).length > 0) && (
          <div className="screen amber" style={{ fontSize: 15, maxHeight: 120, overflow: "auto" }}>
            {unknown.map((u) => (
              <div key={u}>UNKNOWN KEY: {u}</div>
            ))}
            {Object.entries(errors).map(([k, e]) => (
              <div key={k}>
                ERR {k}: {e.split("\n")[0].slice(0, 120)}
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="API CATALOG — LIVE PROBE" className="span-12">
        <ApiBrowser />
      </Panel>
    </StationGrid>
  );
}

/** Fetch `a.api` once, list keys, and let the operator watch any read key live. */
function ApiBrowser() {
  const link = useMC((s) => s.link);
  const [api, setApi] = useState<ApiEntry[] | null>(null);
  const [q, setQ] = useState("");
  const [watch, setWatch] = useState<string[]>([]);
  const load = async () => {
    const r = await getClient()?.run(K.api);
    if (Array.isArray(r?.value)) setApi(r!.value as unknown as ApiEntry[]);
  };
  useEffect(() => {
    if (link === "open" && !api) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link]);
  const filtered = useMemo(() => {
    const s = q.toLowerCase();
    return (api ?? []).filter((e) => !s || e.apistring.toLowerCase().includes(s) || e.name?.toLowerCase().includes(s)).slice(0, 200);
  }, [api, q]);
  return (
    <div className="row" style={{ alignItems: "flex-start" }}>
      <div style={{ flex: "2 1 520px" }} className="panel-body">
        <div className="row">
          <label className="field" style={{ flex: 3 }}>
            FILTER ({api?.length ?? 0} KEYS)
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. orbit, v.alt, mj." />
          </label>
          <div style={{ flex: 1, display: "flex", alignItems: "flex-end" }}>
            <PushButton label="RELOAD a.api" onPress={load} disabled={link !== "open"} />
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
