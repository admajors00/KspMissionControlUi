import { type CSSProperties, useId, useState } from "react";
import type { Condition, CondOp } from "../../core/layout/instruments";
import { isNumeric } from "./formats";
import { KeyList, type KnownKey, useKeyCatalog } from "./keyCatalog";

/**
 * The item list every instrument module's settings use (readouts, rows, lamps, buttons…): one row per item with its
 * main settings, ⚙ for the rest, ▲ ▼ to reorder and ✕ to remove. Which settings it shows comes from `columns`.
 */

export type ColumnType = "key" | "label" | "text" | "number" | "limit" | "check" | "select" | "conditions";

export interface Column<T> {
  field: Extract<keyof T, string>;
  label: string;
  type: ColumnType;
  options?: readonly { value: string; label: string }[];
  placeholder?: string;
  /** Under ⚙ rather than in the row. */
  more?: boolean;
  /** Only for items this is true of (the longitude key only for lat/lon). */
  showIf?: (item: T) => boolean;
}

type Item = Record<string, unknown>;

export function ItemTable<T extends object>(props: {
  items: T[];
  columns: Column<T>[];
  onChange: (items: T[]) => void;
  /** The add buttons: each makes a new item. */
  add: { label: string; make: () => T }[];
  /** Picking a known key fills in an item's label, format and unit (unless its label was typed). */
  autofill?: boolean;
}) {
  const { items, columns, onChange, add } = props;
  const [open, setOpen] = useState<number | null>(null);
  const listId = useId();
  const catalog = useKeyCatalog();
  const main = columns.filter((c) => !c.more);
  const more = columns.filter((c) => c.more);
  const set = (i: number, patch: Item) => onChange(items.map((it, j) => (j === i ? ({ ...it, ...patch } as T) : it)));
  const setField = (i: number, col: Column<T>, value: unknown) => {
    const it = items[i] as Item;
    const known = col.type === "key" && col.field === "key" && props.autofill ? catalog.get(String(value).trim()) : undefined;
    const typedLabel = it.label && it.label !== catalog.get(String(it.key ?? ""))?.label;
    if (known && !typedLabel) set(i, { key: value, label: known.label, format: known.format, unit: known.unit });
    else set(i, { [col.field]: value });
  };
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= items.length) return;
    const out = [...items];
    [out[i], out[j]] = [out[j], out[i]];
    onChange(out);
    setOpen(open === i ? j : open === j ? i : open);
  };
  const grid = { "--cols": main.length } as CSSProperties;
  return (
    <div className="item-table">
      <KeyList id={listId} catalog={catalog} />
      <div className="field-editor" role="list">
        <div className="it-main it-head" style={grid} aria-hidden>
          <span />
          {main.map((c) => (
            <span key={c.field}>{c.label}</span>
          ))}
          <span />
        </div>
        {items.map((it, i) => {
          const extra = more.filter((c) => !c.showIf || c.showIf(it));
          return (
            <div className="fe-row" role="listitem" key={i}>
              <div className="it-main" style={grid}>
                <span className="fe-move">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
                    ▲
                  </button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label="Move down">
                    ▼
                  </button>
                </span>
                {main.map((c) => (
                  <span key={c.field} className="it-cell">
                    {(!c.showIf || c.showIf(it)) && <Cell col={c} value={(it as Item)[c.field]} listId={listId} catalog={catalog} onChange={(v) => setField(i, c, v)} />}
                  </span>
                ))}
                <span className="fe-actions">
                  <button type="button" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} disabled={!extra.length} title="More settings">
                    ⚙
                  </button>
                  <button type="button" className="x" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Remove">
                    ✕
                  </button>
                </span>
              </div>
              {open === i && extra.length > 0 && (
                <div className="fe-more">
                  {extra.map((c) => (
                    <label key={c.field} className={c.type === "check" ? "check" : c.type === "conditions" ? "it-wide" : ""}>
                      {c.type !== "check" && c.label}
                      <Cell col={c} value={(it as Item)[c.field]} listId={listId} catalog={catalog} onChange={(v) => setField(i, c, v)} />
                      {c.type === "check" && c.label}
                    </label>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {items.length === 0 && <div className="dim">NOTHING YET.</div>}
      </div>
      <div className="row it-add">
        {add.map((a) => (
          <button key={a.label} type="button" className="pb" onClick={() => onChange([...items, a.make()])}>
            <span className="pip" />
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const numOrUndef = (s: string): number | undefined => (s.trim() === "" || Number.isNaN(Number(s)) ? undefined : Number(s));

/** A number typed as a number, anything else (a key) as text. */
const limitValue = (s: string): number | string | undefined => (s.trim() === "" ? undefined : isNumeric(s) ? Number(s) : s.trim());

function Cell(props: { col: Column<never>; value: unknown; listId: string; catalog: ReadonlyMap<string, KnownKey>; onChange: (v: unknown) => void }) {
  const { col, value, listId, onChange } = props;
  const text = value === undefined || value === null ? "" : String(value);
  switch (col.type) {
    case "key":
      return <input list={listId} value={text} onChange={(e) => onChange(e.target.value)} placeholder={col.placeholder ?? "v.altitude"} aria-label={col.label} spellCheck={false} className={col.field === "key" && !text.trim() ? "invalid" : ""} />;
    case "label":
      return <input value={text} onChange={(e) => onChange(e.target.value.toUpperCase())} placeholder={col.placeholder ?? "LABEL"} aria-label={col.label} />;
    case "text":
      return <input value={text} onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value)} placeholder={col.placeholder} aria-label={col.label} spellCheck={false} />;
    case "number":
      return <input inputMode="decimal" value={text} onChange={(e) => onChange(numOrUndef(e.target.value))} placeholder={col.placeholder} aria-label={col.label} />;
    case "limit":
      return <input list={listId} value={text} onChange={(e) => onChange(limitValue(e.target.value))} placeholder={col.placeholder ?? "NUMBER OR KEY"} aria-label={col.label} spellCheck={false} />;
    case "check":
      return <input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked || undefined)} aria-label={col.label} />;
    case "select":
      return (
        <select value={text} onChange={(e) => onChange(e.target.value === "" ? undefined : e.target.value)} aria-label={col.label}>
          {(col.options ?? []).map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    case "conditions":
      return <ConditionList value={Array.isArray(value) ? (value as Condition[]) : []} listId={listId} onChange={onChange} />;
  }
}

const OP_LABELS: { op: CondOp; label: string }[] = [
  { op: "true", label: "IS TRUE" },
  { op: "false", label: "IS FALSE" },
  { op: "notFalse", label: "IS NOT FALSE" },
  { op: ">", label: ">" },
  { op: "<", label: "<" },
  { op: "=", label: "=" },
  { op: "!=", label: "≠" },
];
const needsValue = (op: CondOp) => op !== "true" && op !== "false" && op !== "notFalse";
/** A value that names another key ("@source.field" or "x.name") is compared with that key's value. */
const looksLikeKey = (s: string) => /^@|^[a-z]+\.[a-z]/i.test(s.trim());

/** Conditions that must all hold: key, test, and a number, text or another key to compare with. */
export function ConditionList({ value, listId, onChange }: { value: Condition[]; listId: string; onChange: (v: Condition[]) => void }) {
  const set = (i: number, c: Condition) => onChange(value.map((x, j) => (j === i ? c : x)));
  const setValue = (i: number, s: string) => {
    const { value: _v, ref: _r, ...rest } = value[i];
    if (s.trim() === "") return set(i, rest);
    if (looksLikeKey(s)) return set(i, { ...rest, ref: s.trim() });
    set(i, { ...rest, value: isNumeric(s) ? Number(s) : s });
  };
  return (
    <span className="cond-list">
      {value.map((c, i) => (
        <span className="cond-row" key={i}>
          <input list={listId} value={c.key} onChange={(e) => set(i, { ...c, key: e.target.value })} placeholder="KEY" aria-label="Condition key" spellCheck={false} />
          <select value={c.op} onChange={(e) => set(i, { ...c, op: e.target.value as CondOp })} aria-label="Test">
            {OP_LABELS.map((o) => (
              <option key={o.op} value={o.op}>
                {o.label}
              </option>
            ))}
          </select>
          {needsValue(c.op) ? (
            <input list={listId} value={c.ref ?? (c.value === undefined ? "" : String(c.value))} onChange={(e) => setValue(i, e.target.value)} placeholder="VALUE OR KEY" aria-label="Compare with" spellCheck={false} />
          ) : (
            <span />
          )}
          <button type="button" className="x" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remove condition">
            ✕
          </button>
        </span>
      ))}
      <button type="button" className="chip" onClick={() => onChange([...value, { key: "", op: "true" }])}>
        + CONDITION
      </button>
    </span>
  );
}
