import { asBool, asNumber, type TelemetryValue } from "../../core/api/protocol";
import type { Condition, Field, Tone } from "../../core/layout/instruments";
import { type Formatted, formatValue, isNumeric, rowText } from "./formats";

/** What the instrument modules work out from their settings and the values they read. Pure, unit tested. */

export type Read = (key: string | undefined) => TelemetryValue | undefined;

// ---------- templates: "{key}" or "{key:format}" inside a unit or a text ----------

const TEMPLATE = /\{([^{}:\s]+)(?::([a-z0-9]+))?\}/gi;

export function templateKeys(text: string | undefined): string[] {
  return text ? [...text.matchAll(TEMPLATE)].map((m) => m[1]) : [];
}

export function fillTemplate(text: string, read: Read): string {
  return text.replace(TEMPLATE, (_, key: string, format?: string) => {
    const { value, unit } = formatValue(format ?? "raw", undefined, read(key));
    return unit && unit !== "%" && unit !== "°" ? `${value} ${unit}` : `${value}${unit}`;
  });
}

// ---------- fields ----------

/** A limit given as a number, or as a key to read it from. */
export function limitOf(v: number | string | undefined, read: Read): number | undefined {
  if (v === undefined || v === "") return undefined;
  if (typeof v === "number") return v;
  return isNumeric(v) ? Number(v) : asNumber(read(v));
}

const keyIn = (v: number | string | undefined): string[] => (typeof v === "string" && v && !isNumeric(v) ? [v] : []);

/** Every key a field reads, so the module streams them all. */
export function fieldKeys(f: Field): string[] {
  return [f.key, f.key2, f.alarmKey, ...keyIn(f.redBelow), ...keyIn(f.redAbove), ...keyIn(f.max), ...keyIn(f.min), ...templateKeys(f.unit)].filter((k): k is string => !!k);
}

/** The value and unit a readout shows. */
export function fieldText(f: Field, read: Read): Formatted {
  return formatValue(f.format, f.unit === undefined ? undefined : fillTemplate(f.unit, read), read(f.key), read(f.key2));
}

/** A list row's value and unit columns. */
export function fieldRow(f: Field, read: Read): [string, string] {
  return rowText(f.format, f.unit === undefined ? undefined : fillTemplate(f.unit, read), read(f.key), read(f.key2));
}

/** Red outside the limits (tested on the alarm key, if there is one), else the field's own tone. */
export function toneOf(f: Field, read: Read): Tone | undefined {
  const x = asNumber(read(f.alarmKey || f.key));
  if (x !== undefined && Number.isFinite(x)) {
    const lo = limitOf(f.redBelow, read);
    const hi = limitOf(f.redAbove, read);
    if (lo !== undefined && x < lo) return "red";
    if (hi !== undefined && x > hi) return "red";
  }
  return f.tone;
}

export const hasValue = (f: Field, read: Read): boolean => read(f.key) !== undefined && read(f.key) !== null;

/** A bar gauge: the value and full scale it shows. "pct" fields go 0–1 → 0–100 %, full scale 1 unless set. Negative = not aboard. */
export function gaugeReading(f: Field, read: Read): { value: number | undefined; max: number | undefined; unit: string | undefined } {
  const pct = f.format === "pct";
  const raw = asNumber(read(f.key));
  const max = limitOf(f.max, read) ?? (pct ? 1 : undefined);
  const scale = pct ? 100 : 1;
  return {
    value: raw !== undefined && raw >= 0 ? raw * scale : undefined,
    max: max !== undefined ? max * scale : undefined,
    unit: f.unit ?? (pct ? "%" : undefined),
  };
}

/** Is a gauge's resource missing (no value, -1 = not aboard, or no full scale)? */
export function gaugeMissing(f: Field, read: Read): boolean {
  const { value, max } = gaugeReading(f, read);
  return value === undefined || !max;
}

/** A dial: where the needle sits between its zero and full scale (0–1), and the text under it. */
export function dialReading(f: Field, read: Read): { frac: number | undefined; text: Formatted; redFrom: number | undefined; redTo: number | undefined } {
  const min = limitOf(f.min, read) ?? 0;
  const max = limitOf(f.max, read) ?? 100;
  const span = max - min || 1;
  const x = asNumber(read(f.key));
  const at = (v: number | undefined) => (v === undefined ? undefined : Math.min(1, Math.max(0, (v - min) / span)));
  const lo = limitOf(f.redBelow, read);
  const hi = limitOf(f.redAbove, read);
  return {
    frac: at(x),
    text: fieldText(f, read),
    redFrom: hi !== undefined ? at(hi) : lo !== undefined ? 0 : undefined,
    redTo: hi !== undefined ? 1 : lo !== undefined ? at(lo) : undefined,
  };
}

// ---------- conditions ----------

export function holds(c: Condition, read: Read): boolean {
  const v = read(c.key);
  switch (c.op) {
    case "true":
      return asBool(v) === true;
    case "false":
      return asBool(v) === false;
    case "notFalse":
      return asBool(v) !== false;
  }
  const other = c.ref ? read(c.ref) : c.value;
  if (v === undefined || v === null || other === undefined || other === null) return false;
  const a = asNumber(v);
  const b = asNumber(other as TelemetryValue);
  if (c.op === ">" || c.op === "<") return a !== undefined && b !== undefined && (c.op === ">" ? a > b : a < b);
  const same = a !== undefined && b !== undefined ? a === b : String(v).toLowerCase() === String(other).toLowerCase();
  return c.op === "=" ? same : !same;
}

/** Every condition holds (none = yes). */
export const allHold = (cs: readonly Condition[] | undefined, read: Read): boolean => (cs ?? []).every((c) => holds(c, read));

export const anyHolds = (cs: readonly Condition[] | undefined, read: Read): boolean => (cs ?? []).some((c) => holds(c, read));

export function conditionKeys(cs: readonly Condition[] | undefined): string[] {
  return (cs ?? []).flatMap((c) => [c.key, ...(c.ref ? [c.ref] : [])]).filter(Boolean);
}
