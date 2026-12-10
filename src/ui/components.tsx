import { CSSProperties, ReactNode, useEffect, useId, useRef, useState } from "react";
import { CUSTOM_PREFIX, MAX_SPAN, MIN_SPAN } from "../state/layout";
import { useGrid } from "./gridContext";

// ---------- Panel ----------

export function Panel(props: {
  title: string;
  /** Stable layout key; defaults to the title. */
  id?: string;
  className?: string;
  hazard?: boolean;
  children: ReactNode;
  /** Shown as ✎ in layout edit mode (data panels). */
  onEdit?: () => void;
}) {
  const grid = useGrid();
  const key = props.id ?? props.title;
  let cls = props.className ?? "";
  const defaultSpan = Number(/\bspan-(\d+)\b/.exec(cls)?.[1] ?? 12);
  let span = defaultSpan;
  let style: CSSProperties | undefined;
  const [over, setOver] = useState(false);
  if (grid) {
    const l = grid.layout;
    if (l.hidden?.includes(key)) return <section hidden data-panel-key={key} data-panel-title={props.title} />;
    span = l.spans?.[key] ?? defaultSpan;
    if (span !== defaultSpan) cls = `${cls.replace(/\bspan-\d+\b/, "")} span-${span}`;
    if (l.order) {
      const i = l.order.indexOf(key);
      style = { order: i < 0 ? 1000 : i };
    }
  }
  const editing = !!grid?.editing;
  return (
    <section
      className={`panel ${props.hazard ? "hazard-edge" : ""} ${cls} ${editing ? "editing" : ""} ${over ? "drop-target" : ""}`}
      aria-label={props.title}
      data-panel-key={key}
      data-panel-title={props.title}
      style={style}
      onDragOver={
        editing
          ? (e) => {
              if (!grid!.dragging.current || grid!.dragging.current === key) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              setOver(true);
            }
          : undefined
      }
      onDragLeave={editing ? () => setOver(false) : undefined}
      onDrop={
        editing
          ? (e) => {
              e.preventDefault();
              setOver(false);
              const from = grid!.dragging.current;
              if (from && from !== key) grid!.move(from, key);
              grid!.dragging.current = null;
            }
          : undefined
      }
    >
      <span className="rivet tl" />
      <span className="rivet tr" />
      <span className="rivet bl" />
      <span className="rivet br" />
      <h2
        className={`plate ${editing ? "grab" : ""}`}
        draggable={editing}
        onDragStart={
          editing
            ? (e) => {
                grid!.dragging.current = key;
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", key);
              }
            : undefined
        }
        onDragEnd={editing ? () => (grid!.dragging.current = null) : undefined}
        title={editing ? "Drag onto another panel to move" : undefined}
      >
        {editing && <span aria-hidden>⠿ </span>}
        {props.title}
      </h2>
      {editing && (
        <div className="panel-tools" role="toolbar" aria-label={`${props.title} layout`}>
          <button onClick={() => grid!.shift(key, -1)} title="Move earlier" aria-label="Move earlier">◀</button>
          <button onClick={() => grid!.shift(key, 1)} title="Move later" aria-label="Move later">▶</button>
          <button onClick={() => grid!.resize(key, span - 1)} disabled={span <= MIN_SPAN} title="Narrower" aria-label="Narrower">−</button>
          <span className="span-readout" title="Width in grid columns (of 12)">{span}</span>
          <button onClick={() => grid!.resize(key, span + 1)} disabled={span >= MAX_SPAN} title="Wider" aria-label="Wider">+</button>
          {props.onEdit && (
            <button onClick={props.onEdit} title="Edit fields" aria-label="Edit fields">✎</button>
          )}
          <button className="x" onClick={() => grid!.hide(key)} title={key.startsWith(CUSTOM_PREFIX) ? "Delete panel" : "Hide panel"} aria-label="Hide panel">✕</button>
        </div>
      )}
      <div className="panel-body">{props.children}</div>
    </section>
  );
}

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

// ---------- Push button with indicator pip ----------

export function PushButton(props: {
  label: string;
  onPress: () => Promise<unknown> | void;
  lit?: boolean;
  tone?: "green" | "amber" | "red";
  face?: "amber" | "red";
  disabled?: boolean;
  title?: string;
}) {
  const [busy, setBusy] = useState(false);
  const press = async () => {
    setBusy(true);
    try {
      await props.onPress();
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      className={`pb ${props.lit ? "lit" : ""} ${props.tone ?? ""} ${props.face ? props.face + "-face" : ""} ${busy ? "pending" : ""}`}
      onClick={press}
      disabled={props.disabled}
      aria-pressed={props.lit}
      title={props.title}
    >
      <span className="pip" />
      {props.label}
    </button>
  );
}

// ---------- Guarded switch (two-step: lift cover, flip toggle) ----------

export function GuardedSwitch(props: {
  label: string;
  onFire: () => Promise<unknown> | void;
  disabled?: boolean;
  /** Require a second confirm flip within this window (ms) after arming. */
  armMs?: number;
}) {
  const [open, setOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const [fired, setFired] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    if (!open) setArmed(false);
    if (!open) return;
    // the cover drops back after 6 s if nothing happens
    const t = setTimeout(() => setOpen(false), 6000);
    return () => clearTimeout(t);
  }, [open, armed]);

  const flip = async () => {
    if (props.disabled || !open) return;
    if (props.armMs && !armed) {
      setArmed(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setArmed(false), props.armMs);
      return;
    }
    setArmed(false);
    setFired(true);
    try {
      await props.onFire();
    } finally {
      setTimeout(() => {
        setFired(false);
        setOpen(false);
      }, 600);
    }
  };

  return (
    <div className="guarded">
      <div className="gs-label">{props.label}</div>
      <div className="gs-housing">
        <div className="gs-base">
          <button
            className={`gs-toggle ${fired ? "up" : ""}`}
            onClick={flip}
            disabled={props.disabled || !open}
            tabIndex={open ? 0 : -1}
            aria-label={`${props.label} switch${props.armMs ? (armed ? " — armed, flip again to fire" : " — flip to arm") : ""}`}
          />
        </div>
        <button
          className={`gs-cover ${open ? "open" : ""}`}
          onClick={() => !props.disabled && setOpen((o) => !o)}
          aria-label={`${props.label} guard ${open ? "close" : "open"}`}
          aria-expanded={open}
          disabled={props.disabled}
        >
          {!open && "GUARD"}
        </button>
      </div>
      <div className={`gs-state ${armed ? "armed" : ""}`} aria-live="polite">
        {props.disabled ? "INHIBIT" : fired ? "FIRE" : armed ? "ARMED" : open ? "SAFE—OPEN" : "SAFE"}
      </div>
    </div>
  );
}

// ---------- Rotary selector ----------

export function Rotary(props: {
  label: string;
  options: readonly { value: string; label: string }[];
  value: string | undefined;
  onSelect: (v: string) => void;
  disabled?: boolean;
  sweep?: number; // total degrees
}) {
  const sweep = props.sweep ?? 270;
  const n = props.options.length;
  const angleOf = (i: number) => -sweep / 2 + (n === 1 ? 0 : (sweep * i) / (n - 1));
  const idx = Math.max(0, props.options.findIndex((o) => o.value === props.value));
  const id = useId();
  return (
    <div className="rotary" role="radiogroup" aria-labelledby={id}>
      <div className="rotary-dial">
        {props.options.map((o, i) => {
          const a = ((angleOf(i) - 90) * Math.PI) / 180;
          const r = 100;
          return (
            <button
              key={o.value}
              role="radio"
              aria-checked={o.value === props.value}
              className={`rotary-stop ${o.value === props.value ? "active" : ""}`}
              style={{ transform: `translate(calc(${Math.cos(a) * r}px - 50%), calc(${Math.sin(a) * r}px - 50%))` }}
              disabled={props.disabled}
              onClick={() => props.onSelect(o.value)}
            >
              {o.label}
            </button>
          );
        })}
        <div className="rotary-knob" style={{ transform: `rotate(${angleOf(idx)}deg)` }} aria-hidden />
      </div>
      <div id={id} className="gs-label" style={{ fontFamily: "var(--stencil)", color: "var(--plate)", letterSpacing: 2 }}>
        {props.label}
      </div>
    </div>
  );
}

// ---------- Throttle lever ----------

export function ThrottleLever(props: { value: number | undefined; onChange: (v: number) => void; disabled?: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const [local, setLocal] = useState<number | null>(null);
  const dragging = useRef(false);
  const shown = local ?? props.value ?? 0;

  const fromEvent = (e: React.PointerEvent) => {
    const r = track.current!.getBoundingClientRect();
    const v = 1 - (e.clientY - r.top - 8) / (r.height - 16);
    return Math.min(1, Math.max(0, v));
  };
  const commit = (v: number) => {
    setLocal(v);
    props.onChange(v);
  };
  return (
    <div
      ref={track}
      className="throttle-track"
      role="slider"
      tabIndex={props.disabled ? -1 : 0}
      aria-label="Throttle"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown * 100)}
      aria-disabled={props.disabled}
      onPointerDown={(e) => {
        if (props.disabled) return;
        dragging.current = true;
        (e.target as Element).setPointerCapture(e.pointerId);
        commit(fromEvent(e));
      }}
      onPointerMove={(e) => dragging.current && commit(fromEvent(e))}
      onPointerUp={() => {
        dragging.current = false;
        setTimeout(() => setLocal(null), 800);
      }}
      onKeyDown={(e) => {
        if (props.disabled) return;
        const step = e.shiftKey ? 0.01 : 0.1;
        const map: Record<string, number> = { ArrowUp: shown + step, ArrowDown: shown - step, PageUp: 1, PageDown: 0, Home: 0, End: 1, z: 1, x: 0 };
        if (e.key in map) {
          e.preventDefault();
          commit(Math.min(1, Math.max(0, map[e.key])));
          setTimeout(() => setLocal(null), 800);
        }
      }}
    >
      <div className="ticks" aria-hidden>
        {Array.from({ length: 11 }, (_, i) => (
          <span key={i} />
        ))}
      </div>
      <div className="throttle-fill" style={{ height: `calc(${shown * 100}% - ${shown * 16}px)` }} />
      <div className="throttle-handle" style={{ bottom: `calc(8px + ${shown} * (100% - 16px))` }}>
        {Math.round(shown * 100)}%
      </div>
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
      <span style={{ textAlign: "right" }}>
        {props.value === undefined ? "----" : props.value.toFixed(props.value < 100 ? 1 : 0)}
        {props.unit ? ` ${props.unit}` : ""}
      </span>
    </div>
  );
}
