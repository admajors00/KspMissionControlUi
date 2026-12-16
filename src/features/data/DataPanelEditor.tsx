import { useId, useMemo, useState } from "react";
import { useApiCatalog } from "../../app/hooks";
import type { EditorProps } from "../../app/panel";
import type { FieldSpec, FieldView } from "../../core/layout/fieldSpec";
import { Modal, PushButton } from "../../ui/components";
import { CURATED_KEYS, FORMATS, guessFormat, VIEWS } from "./fields";

export interface DataConfig {
  fields: FieldSpec[];
}

function newField(view: FieldView = "seg"): FieldSpec {
  return { key: "", label: "", view, format: "num1" };
}

/** Modal editor for a data panel's title and fields. */
export function DataPanelEditor(props: EditorProps<DataConfig>) {
  const [title, setTitle] = useState(props.title);
  const [fields, setFields] = useState<FieldSpec[]>(() => props.config.fields.map((f) => ({ ...f })));
  const [open, setOpen] = useState<number | null>(null);
  const listId = useId();
  const api = useApiCatalog();
  const catalog = useMemo(() => {
    const m = new Map<string, { label: string; format: string; unit?: string }>();
    for (const c of CURATED_KEYS) m.set(c.key, c);
    for (const e of api) if (!e.isAction && !m.has(e.apistring)) m.set(e.apistring, { label: (e.name ?? e.apistring).toUpperCase().slice(0, 24), ...guessFormat(e.apistring, e.units) });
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
    <Modal title="PANEL CONFIGURATION" label="Edit panel fields" wide onClose={props.onCancel}>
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
            <PushButton label="CANCEL" onPress={props.onCancel} />
            <button className="pb amber-face" disabled={!valid} onClick={() => props.onSave({ title: title.trim() || "PANEL", config: { fields: fields.map(clean) } })}>
              <span className="pip" />
              SAVE
            </button>
          </div>
    </Modal>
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
