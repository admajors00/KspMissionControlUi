
// ---------- model ----------

/** How one telemetry field is drawn inside a data panel. */
export type FieldView = "big" | "seg" | "row" | "chart" | "gauge";

export interface FieldSpec {
  /** Telemetry API key, e.g. "v.altitude". */
  key: string;
  /** Second key, used by the lat/lon format (longitude). */
  key2?: string;
  label: string;
  view: FieldView;
  /** Format id from ui/fields FORMATS. */
  format: string;
  /** Unit override. Leave undefined to use the format's own unit. */
  unit?: string;
  tone?: "amber" | "green" | "red";
  /** Show red when the value is below / above these limits. */
  redBelow?: number;
  redAbove?: number;
  /** Strip chart options. */
  color?: string;
  height?: number;
  /** Gauge full-scale: a number, or a telemetry key to read it from. */
  max?: string;
  /** Start a new row even if the previous field has the same view. */
  newRow?: boolean;
}

export interface DataPanelSpec {
  title: string;
  fields: FieldSpec[];
}

export interface CustomPanel {
  id: string;
  kind: "data" | "camera";
  title: string;
  span: number;
  hazard?: boolean;
  fields: FieldSpec[];
}

/** Everything the operator changed on one station. An empty object means "the built-in default layout". */
export interface StationLayout {
  /** Panel keys in display order. Absent until the operator first moves something. */
  order?: string[];
  hidden?: string[];
  spans?: Record<string, number>;
  /** Field overrides for built-in data panels, by panel key. */
  data?: Record<string, DataPanelSpec>;
  custom?: CustomPanel[];
}

export type Layouts = Record<string, StationLayout>;

export const CUSTOM_PREFIX = "custom:";

/** Validate an imported layout, dropping anything malformed. */
export function sanitizeLayouts(raw: unknown): Layouts {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Layout must be a JSON object keyed by station");
  const out: Layouts = {};
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : undefined);
  const fields = (v: unknown): FieldSpec[] =>
    Array.isArray(v)
      ? v.filter((f) => f && typeof f.key === "string" && typeof f.view === "string").map((f) => ({ label: "", format: "num1", ...f }))
      : [];
  for (const [station, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== "object") continue;
    const s = v as Record<string, unknown>;
    const l: StationLayout = {};
    const order = strs(s.order);
    if (order) l.order = order;
    const hidden = strs(s.hidden);
    if (hidden) l.hidden = hidden;
    if (s.spans && typeof s.spans === "object") {
      l.spans = {};
      for (const [k, n] of Object.entries(s.spans as Record<string, unknown>)) if (typeof n === "number") l.spans[k] = Math.max(1, Math.min(12, n));
    }
    if (s.data && typeof s.data === "object") {
      l.data = {};
      for (const [k, d] of Object.entries(s.data as Record<string, unknown>)) {
        const dd = d as Record<string, unknown>;
        if (dd && typeof dd.title === "string") l.data[k] = { title: dd.title, fields: fields(dd.fields) };
      }
    }
    if (Array.isArray(s.custom)) {
      l.custom = s.custom
        .filter((c) => c && typeof c.id === "string" && (c.kind === "data" || c.kind === "camera"))
        .map((c) => ({ id: c.id, kind: c.kind, title: String(c.title ?? "PANEL"), span: Number(c.span) || 4, hazard: !!c.hazard, fields: fields(c.fields) }));
    }
    out[station] = l;
  }
  return out;
}

/** localStorage key of the old per-station layout (read once to migrate it to the v2 layout). */
export const LS_LAYOUT_V1 = "mc.layout.v1";

/** The saved v1 layout, if any. */
export function loadV1Layouts(): Layouts | null {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(LS_LAYOUT_V1) : null;
    return raw ? sanitizeLayouts(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}
