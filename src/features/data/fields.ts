import { K } from "../../core/api/keys";
import { asNumber, type TelemetryValue } from "../../core/api/protocol";
import type { FieldSpec, FieldView } from "../../core/layout/fieldSpec";
import { fmtClock, fmtDist, fmtDuration, fmtLatLon, fmtMET, fmtNum, fmtUT } from "../../ui/format";

export interface Formatted {
  value: string;
  unit: string;
}

interface FormatDef {
  label: string;
  f: (v: TelemetryValue | undefined, v2?: TelemetryValue | undefined) => Formatted;
}

const n = (digits: number): FormatDef => ({
  label: `NUMBER ${digits === 0 ? "0" : "0." + "0".repeat(digits)}`,
  f: (v) => ({ value: fmtNum(asNumber(v), digits), unit: "" }),
});
const deg = (digits: number): FormatDef => ({
  label: `DEGREES 0.${"0".repeat(digits)}°`,
  f: (v) => {
    const x = asNumber(v);
    return { value: x === undefined || !Number.isFinite(x) ? "---.-" : x.toFixed(digits), unit: "°" };
  },
});

/** Value formats a field can use. Ids are stored in saved layouts, so don't rename them. */
export const FORMATS: Record<string, FormatDef> = {
  num0: n(0),
  num1: n(1),
  num2: n(2),
  num3: n(3),
  num4: n(4),
  num5: n(5),
  dist: {
    label: "DISTANCE (m / km / Mm)",
    f: (v) => {
      const [value, unit] = fmtDist(asNumber(v));
      return { value, unit };
    },
  },
  kilo: {
    label: "COMPACT (12.3k)",
    f: (v) => {
      const x = asNumber(v);
      if (x === undefined || !Number.isFinite(x)) return { value: fmtNum(x, 0), unit: "" };
      return { value: Math.abs(x) >= 1e4 ? `${(x / 1000).toFixed(1)}k` : x.toFixed(0), unit: "" };
    },
  },
  pct: {
    label: "PERCENT (0–1 → %)",
    f: (v) => {
      const x = asNumber(v);
      return { value: fmtNum(x !== undefined ? x * 100 : undefined, 0), unit: "%" };
    },
  },
  deg1: deg(1),
  deg2: deg(2),
  deg3: deg(3),
  duration: { label: "DURATION (1m 05s)", f: (v) => ({ value: fmtDuration(asNumber(v)), unit: "" }) },
  clock: { label: "CLOCK (MM:SS)", f: (v) => ({ value: fmtClock(asNumber(v)), unit: "" }) },
  met: { label: "MET (DDD:HH:MM:SS)", f: (v) => ({ value: fmtMET(asNumber(v)), unit: "" }) },
  ut: { label: "KERBIN DATE (Y D HH:MM:SS)", f: (v) => ({ value: fmtUT(asNumber(v)), unit: "" }) },
  latlon: { label: "LAT / LON (2 KEYS)", f: (v, v2) => ({ value: fmtLatLon(asNumber(v), asNumber(v2)), unit: "" }) },
  text: {
    label: "TEXT",
    f: (v) => ({ value: typeof v === "string" ? v.toUpperCase() : v === undefined || v === null ? "----" : String(v).toUpperCase(), unit: "" }),
  },
  bool: {
    label: "ON / OFF",
    f: (v) => {
      if (v === undefined || v === null) return { value: "----", unit: "" };
      const on = typeof v === "boolean" ? v : typeof v === "number" ? v !== 0 : String(v).toLowerCase() === "true";
      return { value: on ? "ON" : "OFF", unit: "" };
    },
  },
  raw: {
    label: "RAW",
    f: (v) => {
      if (v === undefined) return { value: "----", unit: "" };
      if (typeof v === "number") return { value: Math.abs(v) > 1e5 || Number.isInteger(v) ? String(v) : v.toFixed(4), unit: "" };
      const s = typeof v === "string" ? v : JSON.stringify(v);
      return { value: s.length > 40 ? s.slice(0, 40) + "…" : s, unit: "" };
    },
  },
};

export const VIEWS: { id: FieldView; label: string }[] = [
  { id: "big", label: "BIG READOUT" },
  { id: "seg", label: "READOUT" },
  { id: "row", label: "LIST ROW" },
  { id: "chart", label: "STRIP CHART" },
  { id: "gauge", label: "BAR GAUGE" },
];

export function formatField(f: FieldSpec, v: TelemetryValue | undefined, v2?: TelemetryValue | undefined): Formatted {
  const def = FORMATS[f.format] ?? FORMATS.raw;
  const out = def.f(v, v2);
  return { value: out.value, unit: f.unit ?? out.unit };
}

/** Text for a list row: the value column, with the format's own unit folded in unless the field sets a unit. */
export function rowText(f: FieldSpec, v: TelemetryValue | undefined, v2?: TelemetryValue | undefined): [string, string] {
  const def = FORMATS[f.format] ?? FORMATS.raw;
  const out = def.f(v, v2);
  if (f.unit !== undefined) return [out.value, f.unit];
  if (!out.unit) return [out.value, ""];
  return [out.unit === "°" ? `${out.value}°` : `${out.value} ${out.unit}`, ""];
}

/** Tone for a readout: red outside the limits, otherwise the field's base tone. */
export function fieldTone(f: FieldSpec, v: TelemetryValue | undefined): "amber" | "green" | "red" | undefined {
  const x = asNumber(v);
  if (x !== undefined && Number.isFinite(x)) {
    if (f.redBelow !== undefined && x < f.redBelow) return "red";
    if (f.redAbove !== undefined && x > f.redAbove) return "red";
  }
  return f.tone;
}

/** Keys a field needs subscribed. */
export function fieldKeys(f: FieldSpec): string[] {
  const ks = [f.key];
  if (f.key2) ks.push(f.key2);
  if (f.max && !isNumeric(f.max)) ks.push(f.max);
  return ks;
}

export function isNumeric(s: string): boolean {
  return s.trim() !== "" && !Number.isNaN(Number(s));
}

/** Split fields into display groups: consecutive fields with the same view share a row/screen. */
export function groupFields(fields: FieldSpec[]): { view: FieldView; items: FieldSpec[] }[] {
  const out: { view: FieldView; items: FieldSpec[] }[] = [];
  for (const f of fields) {
    const last = out[out.length - 1];
    if (last && last.view === f.view && !f.newRow) last.items.push(f);
    else out.push({ view: f.view, items: [f] });
  }
  return out;
}

// ---------- key catalog for the field picker ----------

const PRETTY: Record<string, string> = { ApA: "APOAPSIS", PeA: "PERIAPSIS", sma: "SEMI-MAJOR AXIS", lan: "LAN", ut: "UNIVERSAL TIME", lat: "LATITUDE", lon: "LONGITUDE", ias: "IAS" };

function pretty(name: string): string {
  return PRETTY[name] ?? name.replace(/([a-z])([A-Z])/g, "$1 $2").toUpperCase();
}

/** Curated keys the consoles already use, with readable labels and a sensible default format. */
export const CURATED_KEYS: { key: string; label: string; format: string; unit?: string }[] = Object.entries(K)
  .filter(([, key]) => !["a.api", "a.mods", "o.maneuverNodes", "dv.stages", "r.resourceNameList"].includes(key))
  .map(([name, key]) => ({ key, label: pretty(name), ...guessFormat(key) }));

/** A reasonable starting format/unit for a key, from its name. */
export function guessFormat(key: string, units?: string): { format: string; unit?: string } {
  const k = key.toLowerCase();
  const u = (units ?? "").toUpperCase();
  if (u === "STRING" || /name|body|situation|biome|mode|state|version/.test(k)) return { format: "text" };
  if (u === "BOOL" || /value$|ispaused|connected|ready/.test(k)) return { format: "bool" };
  if (/alt|apa|pea|sma|distance|heightfromterrain/.test(k) || u === "DISTANCE") return { format: "dist" };
  if (/timeto|period|burntime|time$|delay|countdown/.test(k) || u === "TIME") return { format: "duration" };
  if (/missiontime/.test(k)) return { format: "met" };
  if (/universaltime/.test(k)) return { format: "ut" };
  if (/lat$|long$|inclination|heading|pitch|roll|anomaly|periapsis$|lan$/.test(k) || u === "DEG") return { format: "deg2" };
  if (/speed|velocity|dv/.test(k) || u === "VELOCITY") return { format: "num1", unit: "m/s" };
  if (/kpa/.test(k)) return { format: "num2", unit: "kPa" };
  if (/temp/.test(k) || u === "TEMP") return { format: "num0", unit: "K" };
  if (/ratio|throttle|signalstrength/.test(k)) return { format: "pct" };
  if (/geeforce/.test(k)) return { format: "num2", unit: "g" };
  if (/mass/.test(k)) return { format: "num2", unit: "t" };
  if (/eccentricity/.test(k)) return { format: "num5" };
  return { format: "num1" };
}
