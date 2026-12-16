import { useEffect, useRef } from "react";
import { useServices } from "../app/hooks";
import { chartClock } from "../core/lib/ring";
import { chartWindow, GAP_S } from "../ui/chart";

/** Phosphor strip chart of a key's recent history. Whoever shows it streams the key with `{ chart: true }`. */
export function StripChart(props: {
  dataKey: string;
  label: string;
  format?: (v: number) => string;
  color?: string;
  height?: number;
  /** Seconds of history shown. */
  window?: number;
}) {
  const { history } = useServices();
  const ref = useRef<HTMLCanvasElement>(null);
  const valRef = useRef<HTMLSpanElement>(null);
  // Callers pass inline formatters; keep the latest in a ref so the draw loop isn't restarted on every render.
  const fmtRef = useRef(props.format);
  fmtRef.current = props.format;
  useEffect(() => {
    const color = props.color ?? "#33ff66";
    const span = props.window ?? 120;
    let raf = 0;
    let lastDraw = 0;
    let shown = "";
    const draw = () => {
      const c = ref.current;
      if (!c) return;
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(c.clientWidth * dpr);
      const h = Math.round(c.clientHeight * dpr);
      if (!w || !h) return;
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      const g = c.getContext("2d")!;
      g.clearRect(0, 0, w, h);
      // graticule
      g.strokeStyle = "rgba(51,255,102,0.10)";
      g.lineWidth = 1;
      g.beginPath();
      for (let i = 1; i < 10; i++) {
        const x = Math.round((w * i) / 10) + 0.5;
        g.moveTo(x, 0);
        g.lineTo(x, h);
      }
      for (let i = 1; i < 5; i++) {
        const y = Math.round((h * i) / 5) + 0.5;
        g.moveTo(0, y);
        g.lineTo(w, y);
      }
      g.stroke();
      const ring = history.get(props.dataKey);
      const f = fmtRef.current ?? ((v: number) => v.toFixed(0));
      if (!ring || ring.size < 1) {
        if (valRef.current && shown) valRef.current.textContent = shown = "";
        return;
      }
      const { tMin, tMax } = chartWindow(ring.firstT(), chartClock(), span);
      // Range over visible samples, plus the one just left of the window so the trace runs off the edge cleanly.
      let vMin = Infinity, vMax = -Infinity;
      let prevT = NaN, prevV = NaN;
      ring.forEach((t, v) => {
        if (t < tMin) {
          prevT = t;
          prevV = v;
          return;
        }
        vMin = Math.min(vMin, v);
        vMax = Math.max(vMax, v);
      });
      if (!Number.isNaN(prevT) && tMin - prevT < GAP_S) {
        vMin = Math.min(vMin, prevV);
        vMax = Math.max(vMax, prevV);
      }
      const latest = f(ring.last()!);
      if (valRef.current && latest !== shown) valRef.current.textContent = shown = latest;
      if (!Number.isFinite(vMin)) return; // nothing inside the window
      if (vMin === vMax) {
        vMin -= 1;
        vMax += 1;
      }
      const pad = (vMax - vMin) * 0.1;
      vMin -= pad;
      vMax += pad;
      const X = (t: number) => ((t - tMin) / (tMax - tMin)) * w;
      const Y = (v: number) => h - ((v - vMin) / (vMax - vMin)) * h;
      g.save();
      g.beginPath();
      g.rect(0, 0, w, h);
      g.clip();
      g.strokeStyle = color;
      g.shadowColor = color;
      g.shadowBlur = 8 * dpr;
      g.lineWidth = 2 * dpr;
      g.lineJoin = "round";
      g.beginPath();
      let lastT = NaN, lastX = 0, lastY = 0;
      if (!Number.isNaN(prevT) && tMin - prevT < GAP_S) {
        lastT = prevT;
        g.moveTo(X(prevT), Y(prevV));
      }
      ring.forEach((t, v) => {
        if (t < tMin) return;
        const x = X(t), y = Y(v);
        // Break the trace across a loss of signal instead of joining the two ends with a straight line.
        if (Number.isNaN(lastT) || t - lastT > GAP_S) g.moveTo(x, y);
        else g.lineTo(x, y);
        lastT = t;
        lastX = x;
        lastY = y;
      });
      g.stroke();
      g.shadowBlur = 16 * dpr;
      g.fillStyle = "#d9ffe3";
      g.beginPath();
      g.arc(lastX, lastY, 3 * dpr, 0, Math.PI * 2);
      g.fill();
      g.restore();
      g.fillStyle = "rgba(51,255,102,0.55)";
      g.font = `${12 * dpr}px "VT323", monospace`;
      g.fillText(f(vMax), 4 * dpr, 28 * dpr);
      g.fillText(f(vMin), 4 * dpr, h - 4 * dpr);
    };
    // Redraw every animation frame (capped at ~30 fps) so the trace scrolls smoothly between pushes.
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - lastDraw < 33) return;
      lastDraw = now;
      draw();
    };
    draw();
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [history, props.dataKey, props.color, props.window]);
  return (
    <div className="screen strip" style={{ padding: 0 }}>
      <canvas ref={ref} style={{ height: props.height ?? 150 }} role="img" aria-label={`${props.label} strip chart`} />
      <span className="strip-label">{props.label}</span>
      <span className="strip-value" ref={valRef} />
    </div>
  );
}
