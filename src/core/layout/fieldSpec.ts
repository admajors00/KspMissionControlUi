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

/** Keep the usable fields of a saved or imported list. */
export function sanitizeFields(v: unknown): FieldSpec[] {
  return Array.isArray(v)
    ? v.filter((f) => f && typeof f.key === "string" && typeof f.view === "string").map((f) => ({ label: "", format: "num1", ...f }))
    : [];
}
