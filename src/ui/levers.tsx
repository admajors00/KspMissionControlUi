import { useId, useRef, useState } from "react";

/** The rotary selector and the throttle lever. */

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
