import { create } from "zustand";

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

export const MIN_SPAN = 3;
export const MAX_SPAN = 12;
export const CUSTOM_PREFIX = "custom:";

// ---------- pure reducers (unit tested) ----------

/** Visible order: saved order first (only keys still on the page), then any panel the save doesn't know yet. */
export function effectiveOrder(saved: string[] | undefined, domKeys: string[]): string[] {
  if (!saved) return [...domKeys];
  const present = new Set(domKeys);
  const out = saved.filter((k) => present.has(k));
  for (const k of domKeys) if (!out.includes(k)) out.push(k);
  return out;
}

/** Move `key` onto `target`'s slot (after it when moving forward, before it when moving back). */
export function movePanel(l: StationLayout, domKeys: string[], key: string, target: string): StationLayout {
  const order = effectiveOrder(l.order, domKeys);
  const from = order.indexOf(key);
  const to = order.indexOf(target);
  if (from < 0 || to < 0 || from === to) return l;
  order.splice(from, 1);
  order.splice(to, 0, key);
  return { ...l, order };
}

/** Swap `key` with its visible neighbour (`delta` = -1 left/up, +1 right/down); hidden panels are skipped. */
export function shiftPanel(l: StationLayout, domKeys: string[], key: string, delta: -1 | 1): StationLayout {
  const order = effectiveOrder(l.order, domKeys);
  const hidden = new Set(l.hidden ?? []);
  const visible = order.filter((k) => !hidden.has(k));
  const i = visible.indexOf(key);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= visible.length) return l;
  return movePanel(l, domKeys, key, visible[j]);
}

export function resizePanel(l: StationLayout, key: string, span: number): StationLayout {
  const s = Math.max(MIN_SPAN, Math.min(MAX_SPAN, Math.round(span)));
  if (key.startsWith(CUSTOM_PREFIX)) {
    return { ...l, custom: (l.custom ?? []).map((c) => (CUSTOM_PREFIX + c.id === key ? { ...c, span: s } : c)) };
  }
  return { ...l, spans: { ...l.spans, [key]: s } };
}

export function hidePanel(l: StationLayout, key: string): StationLayout {
  if (key.startsWith(CUSTOM_PREFIX)) return removeCustom(l, key.slice(CUSTOM_PREFIX.length));
  const hidden = l.hidden ?? [];
  return hidden.includes(key) ? l : { ...l, hidden: [...hidden, key] };
}

export function restorePanel(l: StationLayout, key: string): StationLayout {
  return { ...l, hidden: (l.hidden ?? []).filter((k) => k !== key) };
}

export function addCustom(l: StationLayout, p: CustomPanel): StationLayout {
  const custom = [...(l.custom ?? []), p];
  // keep a saved order complete so the new panel lands at the end rather than first
  const order = l.order ? [...l.order, CUSTOM_PREFIX + p.id] : undefined;
  return { ...l, custom, ...(order ? { order } : {}) };
}

export function updateCustom(l: StationLayout, id: string, patch: Partial<CustomPanel>): StationLayout {
  return { ...l, custom: (l.custom ?? []).map((c) => (c.id === id ? { ...c, ...patch, id } : c)) };
}

export function removeCustom(l: StationLayout, id: string): StationLayout {
  const key = CUSTOM_PREFIX + id;
  return {
    ...l,
    custom: (l.custom ?? []).filter((c) => c.id !== id),
    ...(l.order ? { order: l.order.filter((k) => k !== key) } : {}),
  };
}

export function setDataOverride(l: StationLayout, key: string, spec: DataPanelSpec | undefined): StationLayout {
  const data = { ...l.data };
  if (spec) data[key] = spec;
  else delete data[key];
  return { ...l, data };
}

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
      for (const [k, n] of Object.entries(s.spans as Record<string, unknown>)) if (typeof n === "number") l.spans[k] = Math.max(MIN_SPAN, Math.min(MAX_SPAN, n));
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

// ---------- store ----------

const LS_LAYOUT = "mc.layout.v1";

function loadLayouts(): Layouts {
  try {
    const raw = localStorage.getItem(LS_LAYOUT);
    return raw ? sanitizeLayouts(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

interface LayoutState {
  editing: boolean;
  stations: Layouts;
}

export const useLayout = create<LayoutState>(() => ({
  editing: false,
  stations: typeof localStorage !== "undefined" ? loadLayouts() : {},
}));

if (typeof localStorage !== "undefined") {
  useLayout.subscribe((s, prev) => {
    if (s.stations === prev.stations) return;
    try {
      localStorage.setItem(LS_LAYOUT, JSON.stringify(s.stations));
    } catch {
      /* storage unavailable */
    }
  });
}

export function setEditing(editing: boolean) {
  useLayout.setState({ editing });
}

export function updateStation(station: string, fn: (l: StationLayout) => StationLayout) {
  useLayout.setState((s) => ({ stations: { ...s.stations, [station]: fn(s.stations[station] ?? {}) } }));
}

export function resetStation(station: string) {
  useLayout.setState((s) => {
    const stations = { ...s.stations };
    delete stations[station];
    return { stations };
  });
}

export function resetAllLayouts() {
  useLayout.setState({ stations: {} });
}

export function replaceLayouts(stations: Layouts) {
  useLayout.setState({ stations });
}

export function newPanelId(): string {
  return Math.random().toString(36).slice(2, 9);
}
