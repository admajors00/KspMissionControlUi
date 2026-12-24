import type { ApiEntry } from "../services/ApiCatalog";
import { K } from "./keys";

/**
 * Every key a data link can name, for the data-link picker: the computed source fields ("@target.closest"), the keys
 * the consoles use, and the live a.api catalog. Pure; the picker (widgets/KeyPicker.tsx) feeds it what's known now.
 */

export interface KnownKey {
  key: string;
  label: string;
  /** A format id (instruments/formats.ts) that suits the value, and its unit. */
  format: string;
  unit?: string;
  /** Heading the picker lists it under. */
  group: string;
}

/** A source's fields, as the catalog needs them (app/sources.tsx has the full SourceDef). */
export interface CatalogSource {
  id: string;
  title: string;
  fields: readonly { id: string; label: string; format: string; unit?: string }[];
}

export const CONSOLE_GROUP = "CONSOLE KEYS";
export const API_GROUP = "LIVE a.api CATALOG";

const PRETTY: Record<string, string> = { ApA: "APOAPSIS", PeA: "PERIAPSIS", sma: "SEMI-MAJOR AXIS", lan: "LAN", ut: "UNIVERSAL TIME", lat: "LATITUDE", lon: "LONGITUDE", ias: "IAS" };

function pretty(name: string): string {
  return PRETTY[name] ?? name.replace(/([a-z])([A-Z])/g, "$1 $2").toUpperCase();
}

/** Curated keys the consoles already use, with readable labels and a sensible default format. */
export const CURATED_KEYS: { key: string; label: string; format: string; unit?: string }[] = Object.entries(K)
  .filter(([, key]) => !["a.api", "a.mods", "o.maneuverNodes", "o.nextNodeBurn", "tar.offset", "dv.stages", "r.resourceNameList"].includes(key))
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

/** The whole catalog, each key once: computed values first, then the console keys, then the rest of the live catalog. */
export function buildKeyCatalog(sources: Iterable<CatalogSource>, api: readonly ApiEntry[]): KnownKey[] {
  const out = new Map<string, KnownKey>();
  for (const s of sources) for (const f of s.fields) out.set(`@${s.id}.${f.id}`, { key: `@${s.id}.${f.id}`, label: f.label, format: f.format, unit: f.unit, group: `COMPUTED: ${s.title}` });
  for (const c of CURATED_KEYS) if (!out.has(c.key)) out.set(c.key, { ...c, group: CONSOLE_GROUP });
  for (const e of api)
    if (!e.isAction && !out.has(e.apistring)) out.set(e.apistring, { key: e.apistring, label: (e.name ?? e.apistring).toUpperCase().slice(0, 24), ...guessFormat(e.apistring, e.units), group: API_GROUP });
  return [...out.values()];
}

/** The entries matching every word typed, in the key or the label. */
export function filterKeys(entries: readonly KnownKey[], query: string): KnownKey[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...entries];
  return entries.filter((e) => {
    const text = `${e.key} ${e.label}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
