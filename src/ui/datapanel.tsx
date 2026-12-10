import { Fragment, useId, useMemo, useState } from "react";
import { TelemetryValue, asNumber } from "../api/protocol";
import { DataPanelSpec, FieldSpec, FieldView } from "../state/layout";
import { useReadableKeys } from "../state/catalog";
import { useTelemetry } from "../state/store";
import { Gauge, KV, Panel, PushButton, SevenSeg } from "./components";
import { CURATED_KEYS, FORMATS, VIEWS, fieldKeys, fieldTone, formatField, groupFields, guessFormat, isNumeric, rowText } from "./fields";
import { useGrid } from "./gridContext";
import { StripChart } from "./instruments";

// ---------- renderer ----------

/** Draws a list of field specs: readouts share rows, list rows share one CRT screen, charts sit side by side. */
export function DataFields({ fields }: { fields: FieldSpec[] }) {
  const keys = useMemo(() => [...new Set(fields.flatMap(fieldKeys).filter(Boolean))], [fields]);
  const hasChart = fields.some((f) => f.view === "chart");
  const vals = useTelemetry(keys, { chart: hasChart });
  const val = (k: string | undefined): TelemetryValue | undefined => (k ? vals[keys.indexOf(k)] : undefined);
  const grid = useGrid();
  if (!fields.length) return <div className="screen dim">NO FIELDS{grid?.editing ? " — PRESS ✎ TO ADD" : ""}</div>;
  return (
    <>
      {groupFields(fields).map((g, gi) => {
        const wrap = (nodes: React.ReactNode[]) => (nodes.length === 1 ? <Fragment key={gi}>{nodes}</Fragment> : <div className="row" key={gi}>{nodes}</div>);
        switch (g.view) {
          case "big":
          case "seg":
            return wrap(
              g.items.map((f, i) => {
                const { value, unit } = formatField(f, val(f.key), val(f.key2));
                return <SevenSeg key={i} label={f.label} value={value} unit={unit} tone={fieldTone(f, val(f.key))} size={g.view === "big" ? "big" : undefined} />;
              }),
            );
          case "row":
            return (
              <div className="screen" key={gi}>
                <KV rows={g.items.map((f) => [f.label, ...rowText(f, val(f.key), val(f.key2))] as [string, string, string])} />
              </div>
            );
          case "chart":
            return wrap(
              g.items.map((f, i) => (
                <StripChart key={`${i}-${f.key}`} dataKey={f.key} label={f.label} color={f.color} height={f.height} format={(x) => formatField(f, x).value} />
              )),
            );
          case "gauge":
            return (
              <div className="panel-body" key={gi}>
                {g.items.map((f, i) => {
                  const pct = f.format === "pct";
                  const raw = asNumber(val(f.key));
                  const max = f.max ? (isNumeric(f.max) ? Number(f.max) : asNumber(val(f.max))) : pct ? 1 : undefined;
                  const scale = pct ? 100 : 1;
                  return (
                    <Gauge
                      key={i}
                      label={f.label}
                      value={raw !== undefined && raw >= 0 ? raw * scale : undefined}
                      max={max !== undefined ? max * scale : undefined}
                      unit={f.unit ?? (pct ? "%" : undefined)}
                    />
                  );
                })}
              </div>
            );
        }
      })}
    </>
  );
}

/**
 * A built-in console panel made of telemetry fields. It renders its shipped fields until the operator edits
 * it in layout mode; "reset" in the editor brings the shipped fields back.
 */
export function DataPanel(props: { id: string; span: number; hazard?: boolean } & DataPanelSpec) {
  const grid = useGrid();
  const defaults: DataPanelSpec = { title: props.title, fields: props.fields };
  const spec = grid?.layout.data?.[props.id] ?? defaults;
  return (
    <Panel
      id={props.id}
      title={spec.title}
      className={`span-${props.span}`}
      hazard={props.hazard}
      onEdit={grid ? () => grid.openEditor({ key: props.id, kind: "builtin", spec, defaults }) : undefined}
    >
      <DataFields fields={spec.fields} />
    </Panel>
  );
}

// ---------- editor ----------

export function newField(view: FieldView = "seg"): FieldSpec {
  return { key: "", label: "", view, format: "num1" };
}

/** Modal editor for a data panel's title and fields. */
export function DataPanelEditor(props: {
  initial: DataPanelSpec;
  isCustom: boolean;
  onSave: (spec: DataPanelSpec) => void;
  onCancel: () => void;
  onReset?: () => void;
  onDelete?: () => void;
}) {
  const [title, setTitle] = useState(props.initial.title);
  const [fields, setFields] = useState<FieldSpec[]>(() => props.initial.fields.map((f) => ({ ...f })));
  const [open, setOpen] = useState<number | null>(null);
  const listId = useId();
  const api = useReadableKeys();
  const catalog = useMemo(() => {
    const m = new Map<string, { label: string; format: string; unit?: string }>();
    for (const c of CURATED_KEYS) m.set(c.key, c);
    for (const e of api) if (!m.has(e.apistring)) m.set(e.apistring, { label: (e.name ?? e.apistring).toUpperCase().slice(0, 24), ...guessFormat(e.apistring, e.units) });
    return m;
  }, [api]);

  const patch = (i: number, p: Partial<FieldSpec>) => setFields((fs) => fs.map((f, j) => (j === i ? { ...f, ...p } : f)));
  const move = (i: number, d: number) =>
    setFields((fs) => {
      const j = i + d;
      if (j < 0 || j >= fs.length) return fs;
      const out = [...fs];
      [out[i], out[j]] = [out[j], out[i]];
      return out;
    });
  const setKey = (i: number, key: string) => {
    const f = fields[i];
    const known = catalog.get(key.trim());
    // Picking a known key fills in a label, format and unit, unless the operator already typed their own label.
    if (known && (!f.label || f.label === catalog.get(f.key)?.label)) patch(i, { key, label: known.label, format: known.format, unit: known.unit });
    else patch(i, { key });
  };
  const valid = fields.every((f) => f.key.trim());

  return (
    <div className="modal-scrim" role="dialog" aria-modal="true" aria-label="Edit panel fields" onKeyDown={(e) => e.key === "Escape" && props.onCancel()}>
      <div className="modal wide">
        <Panel title="PANEL CONFIGURATION" hazard>
          <datalist id={listId}>
            {[...catalog.entries()].map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </datalist>
          <label className="field">
            PANEL TITLE
            <input value={title} onChange={(e) => setTitle(e.target.value.toUpperCase())} />
          </label>
          <div className="field-editor" role="list">
            <div className="fe-head" aria-hidden>
              <span />
              <span>TELEMETRY KEY</span>
              <span>LABEL</span>
              <span>SHOW AS</span>
              <span>FORMAT</span>
              <span>UNIT</span>
              <span />
            </div>
            {fields.map((f, i) => (
              <div className="fe-row" role="listitem" key={i}>
                <div className="fe-main">
                  <span className="fe-move">
                    <button onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move field up">▲</button>
                    <button onClick={() => move(i, 1)} disabled={i === fields.length - 1} aria-label="Move field down">▼</button>
                  </span>
                  <input list={listId} value={f.key} onChange={(e) => setKey(i, e.target.value)} placeholder="v.altitude" aria-label="Telemetry key" spellCheck={false} className={f.key.trim() ? "" : "invalid"} />
                  <input value={f.label} onChange={(e) => patch(i, { label: e.target.value.toUpperCase() })} placeholder="LABEL" aria-label="Label" />
                  <select value={f.view} onChange={(e) => patch(i, { view: e.target.value as FieldView })} aria-label="Show as">
                    {VIEWS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                  <select value={f.format} onChange={(e) => patch(i, { format: e.target.value })} aria-label="Format">
                    {Object.entries(FORMATS).map(([id, d]) => (
                      <option key={id} value={id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                  <input value={f.unit ?? ""} onChange={(e) => patch(i, { unit: e.target.value === "" ? undefined : e.target.value })} placeholder="auto" aria-label="Unit" />
                  <span className="fe-actions">
                    <button onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} title="More options">⚙</button>
                    <button className="x" onClick={() => setFields((fs) => fs.filter((_, j) => j !== i))} aria-label="Remove field">✕</button>
                  </span>
                </div>
                {open === i && (
                  <div className="fe-more">
                    <label>
                      TONE
                      <select value={f.tone ?? ""} onChange={(e) => patch(i, { tone: (e.target.value || undefined) as FieldSpec["tone"] })}>
                        <option value="">AMBER (DEFAULT)</option>
                        <option value="green">GREEN</option>
                        <option value="red">RED</option>
                      </select>
                    </label>
                    <label>
                      RED BELOW
                      <input inputMode="decimal" value={f.redBelow ?? ""} onChange={(e) => patch(i, { redBelow: numOrUndef(e.target.value) })} />
                    </label>
                    <label>
                      RED ABOVE
                      <input inputMode="decimal" value={f.redAbove ?? ""} onChange={(e) => patch(i, { redAbove: numOrUndef(e.target.value) })} />
                    </label>
                    {f.format === "latlon" && (
                      <label>
                        LONGITUDE KEY
                        <input list={listId} value={f.key2 ?? ""} onChange={(e) => patch(i, { key2: e.target.value || undefined })} placeholder="v.long" />
                      </label>
                    )}
                    {f.view === "chart" && (
                      <>
                        <label>
                          TRACE
                          <select value={f.color ?? ""} onChange={(e) => patch(i, { color: e.target.value || undefined })}>
                            <option value="">GREEN</option>
                            <option value="#ffb000">AMBER</option>
                            <option value="#ff6b60">RED</option>
                            <option value="#7fd4ff">CYAN</option>
                            <option value="#f4f1e6">WHITE</option>
                          </select>
                        </label>
                        <label>
                          HEIGHT PX
                          <input inputMode="numeric" value={f.height ?? ""} placeholder="150" onChange={(e) => patch(i, { height: numOrUndef(e.target.value) })} />
                        </label>
                      </>
                    )}
                    {f.view === "gauge" && (
                      <label>
                        FULL SCALE (NUMBER OR KEY)
                        <input list={listId} value={f.max ?? ""} placeholder="100 or r.resourceMax[LiquidFuel]" onChange={(e) => patch(i, { max: e.target.value || undefined })} />
                      </label>
                    )}
                    <label className="check">
                      <input type="checkbox" checked={!!f.newRow} onChange={(e) => patch(i, { newRow: e.target.checked || undefined })} />
                      START NEW ROW
                    </label>
                  </div>
                )}
              </div>
            ))}
            {fields.length === 0 && <div className="dim">NO FIELDS YET.</div>}
          </div>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <PushButton label="+ READOUT" onPress={() => setFields((fs) => [...fs, newField("seg")])} />
            <PushButton label="+ LIST ROW" onPress={() => setFields((fs) => [...fs, newField("row")])} />
            <PushButton label="+ CHART" onPress={() => setFields((fs) => [...fs, newField("chart")])} />
            <PushButton label="+ GAUGE" onPress={() => setFields((fs) => [...fs, { ...newField("gauge"), format: "num0" }])} />
          </div>
          <p className="dim" style={{ margin: 0, fontSize: 11 }}>
            TYPE OR PICK ANY TELEMACHUS KEY (THE LIST INCLUDES THE LIVE a.api CATALOG WHEN LINKED). FIELDS OF THE SAME KIND NEXT TO EACH OTHER SHARE A ROW.
          </p>
          <div className="row">
            {props.onReset && <PushButton label="RESET TO DEFAULT" onPress={props.onReset} />}
            {props.onDelete && <PushButton label="DELETE PANEL" face="red" onPress={props.onDelete} />}
            <PushButton label="CANCEL" onPress={props.onCancel} />
            <button className="pb amber-face" disabled={!valid} onClick={() => props.onSave({ title: title.trim() || "PANEL", fields: fields.map(clean) })}>
              <span className="pip" />
              SAVE
            </button>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function numOrUndef(s: string): number | undefined {
  return s.trim() === "" || Number.isNaN(Number(s)) ? undefined : Number(s);
}

function clean(f: FieldSpec): FieldSpec {
  const out: FieldSpec = { ...f, key: f.key.trim() };
  for (const k of Object.keys(out) as (keyof FieldSpec)[]) if (out[k] === undefined) delete out[k];
  return out;
}
