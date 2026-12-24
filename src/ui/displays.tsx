import { type ReactNode } from "react";

/** Read-only displays: the seven-segment readout, annunciator lamp, key/value list and bar gauge. */

// ---------- Seven-segment readout ----------

export function SevenSeg(props: {
  label: string;
  value: string;
  unit?: string;
  tone?: "amber" | "green" | "red";
  size?: "small" | "big";
  digits?: number;
}) {
  // DSEG fonts: "8" lights every segment, so a row of 8s draws the unlit "ghost" segments.
  const shown = props.value.replace(/[^0-9.:\- ]/g, "-");
  const ghost = shown.replace(/[0-9\-]/g, "8").replace(/ /g, "!");
  const tone = props.tone === "green" ? "green" : props.tone === "red" ? "red" : "";
  return (
    <div className={`seg ${tone} ${props.size ?? ""}`} role="group" aria-label={`${props.label} ${props.value} ${props.unit ?? ""}`}>
      <div className="seg-label">
        <span>{props.label}</span>
        <span>{props.unit}</span>
      </div>
      <div className="seg-value" aria-hidden>
        <span className="ghost">{ghost}</span>
        <span className="live">{shown.replace(/ /g, "!")}</span>
      </div>
    </div>
  );
}

// ---------- Annunciator lamp ----------

export function Lamp(props: { label: string; on: boolean; color?: "green" | "amber" | "red" | "white"; blink?: boolean; title?: string }) {
  return (
    <div
      className={`lamp ${props.on ? "on" : ""} ${props.color ?? "amber"} ${props.blink ? "blink" : ""}`}
      role="status"
      aria-label={`${props.label} ${props.on ? "on" : "off"}`}
      title={props.title}
    >
      {props.label}
    </div>
  );
}

// ---------- Key/value CRT list ----------

export function KV(props: { rows: [string, ReactNode, string?][] }) {
  return (
    <div className="kv">
      {props.rows.map(([k, v, u]) => (
        <Frag key={k} k={k} v={v} u={u} />
      ))}
    </div>
  );
}
function Frag({ k, v, u }: { k: string; v: ReactNode; u?: string }) {
  return (
    <>
      <span className="k">{k}</span>
      <span className="v">{v}</span>
      <span className="u">{u ?? ""}</span>
    </>
  );
}

// ---------- Bar gauge ----------

export function Gauge(props: { label: string; value: number | undefined; max: number | undefined; unit?: string }) {
  const frac = props.value !== undefined && props.max ? Math.min(1, Math.max(0, props.value / props.max)) : 0;
  const cls = frac < 0.15 ? "low" : frac < 0.35 ? "mid" : "";
  return (
    <div className="gauge" role="meter" aria-label={props.label} aria-valuenow={props.value ?? 0} aria-valuemin={0} aria-valuemax={props.max ?? 0}>
      <span>{props.label}</span>
      <div className={`bar ${cls}`}>
        <i style={{ width: `${frac * 100}%` }} />
      </div>
      <span className="u-text-align-right">
        {props.value === undefined ? "----" : props.value.toFixed(props.value < 100 ? 1 : 0)}
        {props.unit ? ` ${props.unit}` : ""}
      </span>
    </div>
  );
}
