import { K } from "../../core/api/keys";
import { asNumber, type TelemetryValue } from "../../core/api/protocol";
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
  signed1: {
    label: "SIGNED +0.0",
    f: (v) => {
      const x = asNumber(v);
      return { value: x === undefined || !Number.isFinite(x) ? "----" : `${x >= 0 ? "+" : ""}${x.toFixed(1)}`, unit: "" };
    },
  },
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
  utseg: { label: "KERBIN DATE, DIGITS ONLY", f: (v) => ({ value: fmtUT(asNumber(v)).replace(/[YD]/g, ""), unit: "" }) },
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

/** A value in a format, with the unit override (absent = the format's own unit). */
export function formatValue(format: string, unit: string | undefined, v: TelemetryValue | undefined, v2?: TelemetryValue | undefined): Formatted {
  const out = (FORMATS[format] ?? FORMATS.raw).f(v, v2);
  return { value: out.value, unit: unit ?? out.unit };
}

/** Text for a list row: the value column, with the format's own unit folded in unless a unit is given. */
export function rowText(format: string, unit: string | undefined, v: TelemetryValue | undefined, v2?: TelemetryValue | undefined): [string, string] {
  const out = (FORMATS[format] ?? FORMATS.raw).f(v, v2);
  if (unit !== undefined) return [out.value, unit];
  if (!out.unit) return [out.value, ""];
  return [out.unit === "°" ? `${out.value}°` : `${out.value} ${out.unit}`, ""];
}

export function isNumeric(s: string): boolean {
  return s.trim() !== "" && !Number.isNaN(Number(s));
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
