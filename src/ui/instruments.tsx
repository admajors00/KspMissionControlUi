import { useEffect, useRef } from "react";
import { history } from "../state/store";
import { chartClock } from "../state/ring";
import { GAP_S, chartWindow } from "./chart";

// ---------- Phosphor strip chart (canvas, reads ring buffer each frame) ----------

export function StripChart(props: {
  dataKey: string;
  label: string;
  format?: (v: number) => string;
  color?: string;
  height?: number;
  /** Seconds of history shown. */
  window?: number;
}) {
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
  }, [props.dataKey, props.color, props.window]);
  return (
    <div className="screen strip" style={{ padding: 0 }}>
      <canvas ref={ref} style={{ height: props.height ?? 150 }} role="img" aria-label={`${props.label} strip chart`} />
      <span className="strip-label">{props.label}</span>
      <span className="strip-value" ref={valRef} />
    </div>
  );
}

// ---------- Attitude indicator ("8-ball") ----------

export function Navball(props: { heading?: number; pitch?: number; roll?: number; size?: number }) {
  const size = props.size ?? 260;
  const pitch = props.pitch ?? 0;
  const roll = props.roll ?? 0;
  const heading = props.heading ?? 0;
  const pxPerDeg = 2.2;
  const lines = [];
  for (let p = -90; p <= 90; p += 10) {
    const y = -p * pxPerDeg;
    const w = p === 0 ? 260 : p % 30 === 0 ? 70 : 40;
    lines.push(
      <g key={p}>
        <line x1={-w / 2} x2={w / 2} y1={y} y2={y} stroke={p === 0 ? "#fff" : "#e8e2cf"} strokeWidth={p === 0 ? 2 : 1} />
        {p !== 0 && p % 30 === 0 && (
          <>
            <text x={w / 2 + 6} y={y + 4} fill="#e8e2cf" fontSize="11" fontFamily="Share Tech Mono">{Math.abs(p)}</text>
            <text x={-w / 2 - 22} y={y + 4} fill="#e8e2cf" fontSize="11" fontFamily="Share Tech Mono">{Math.abs(p)}</text>
          </>
        )}
      </g>,
    );
  }
  const hdgTicks = [];
  for (let d = -60; d <= 60; d += 10) {
    const h = Math.round((heading + d) / 10) * 10;
    const x = (h - heading) * 2.5;
    const label = ((h % 360) + 360) % 360;
    hdgTicks.push(
      <g key={d} transform={`translate(${x},0)`}>
        <line y1={0} y2={label % 30 === 0 ? 8 : 4} stroke="#ffb000" />
        {label % 30 === 0 && (
          <text y={20} textAnchor="middle" fill="#ffb000" fontSize="11" fontFamily="Share Tech Mono">
            {({ 0: "N", 90: "E", 180: "S", 270: "W" } as Record<number, string>)[label] ?? label / 10}
          </text>
        )}
      </g>,
    );
  }
  return (
    <svg viewBox="-140 -150 280 300" width={size} height={size * 1.07} role="img" aria-label={`Attitude: heading ${heading.toFixed(0)}, pitch ${pitch.toFixed(0)}, roll ${roll.toFixed(0)}`}>
      <defs>
        <clipPath id="ballclip">
          <circle r="110" />
        </clipPath>
        <radialGradient id="ballshade" cx="40%" cy="35%" r="75%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.18)" />
          <stop offset="70%" stopColor="rgba(0,0,0,0)" />
          <stop offset="100%" stopColor="rgba(0,0,0,0.75)" />
        </radialGradient>
        <clipPath id="hdgclip">
          <rect x="-80" y="-2" width="160" height="24" />
        </clipPath>
      </defs>
      <circle r="124" fill="#15181a" stroke="#000" strokeWidth="4" />
      <g clipPath="url(#ballclip)">
        <g transform={`rotate(${-roll}) translate(0 ${pitch * pxPerDeg})`}>
          <rect x="-300" y="-400" width="600" height="400" fill="#1e5a8c" />
          <rect x="-300" y="0" width="600" height="400" fill="#7a4a1c" />
          {lines}
        </g>
        <circle r="110" fill="url(#ballshade)" />
      </g>
      {/* roll scale */}
      {[-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60].map((a) => (
        <line key={a} x1="0" x2="0" y1="-110" y2={a % 30 === 0 ? -122 : -117} stroke="#e8e2cf" strokeWidth="2" transform={`rotate(${a})`} />
      ))}
      <polygon points="0,-108 -6,-98 6,-98" fill="#ffb000" transform={`rotate(${-roll})`} />
      {/* fixed aircraft symbol */}
      <g stroke="#ffb000" strokeWidth="4" fill="none" strokeLinecap="round">
        <path d="M-55 0 H-18 L-8 10 L0 0 L8 10 L18 0 H55" />
        <circle r="3" fill="#ffb000" />
      </g>
      {/* heading tape */}
      <g transform="translate(0,128)">
        <rect x="-80" y="-2" width="160" height="24" fill="#000" stroke="#333" />
        <g clipPath="url(#hdgclip)">{hdgTicks}</g>
        <polygon points="0,-6 -5,-14 5,-14" fill="#ffb000" />
      </g>
    </svg>
  );
}

// ---------- Orbit plot ----------

export function OrbitPlot(props: {
  sma?: number;
  ecc?: number;
  argPe?: number;
  trueAnomaly?: number;
  bodyRadius?: number;
  bodyName?: string;
  atmosphere?: number;
}) {
  const { sma, ecc = 0, argPe = 0, trueAnomaly = 0, bodyRadius = 600000 } = props;
  const valid = sma !== undefined && Number.isFinite(sma) && sma > 0 && ecc < 1;
  const a = valid ? sma! : bodyRadius * 1.5;
  const e = valid ? ecc : 0;
  const b = a * Math.sqrt(1 - e * e);
  const c = a * e;
  const apR = a * (1 + e);
  const scale = 120 / Math.max(apR, bodyRadius * 1.4);
  const w = (argPe * Math.PI) / 180;
  const nu = (trueAnomaly * Math.PI) / 180;
  const r = (a * (1 - e * e)) / (1 + e * Math.cos(nu));
  const vx = r * Math.cos(nu + w) * scale;
  const vy = -r * Math.sin(nu + w) * scale;
  const pex = a * (1 - e) * Math.cos(w) * scale;
  const pey = -a * (1 - e) * Math.sin(w) * scale;
  const apx = -apR * Math.cos(w) * scale;
  const apy = apR * Math.sin(w) * scale;
  return (
    <svg viewBox="-140 -140 280 280" style={{ width: "100%", maxHeight: 340 }} role="img" aria-label="Orbit plot">
      <g stroke="rgba(51,255,102,0.12)">
        {[-120, -80, -40, 0, 40, 80, 120].map((g) => (
          <g key={g}>
            <line x1={g} x2={g} y1={-140} y2={140} />
            <line y1={g} y2={g} x1={-140} x2={140} />
          </g>
        ))}
      </g>
      {props.atmosphere ? (
        <circle r={(bodyRadius + props.atmosphere) * scale} fill="rgba(80,160,255,0.08)" stroke="rgba(80,160,255,0.3)" strokeDasharray="2 3" />
      ) : null}
      <circle r={bodyRadius * scale} fill="#0f3a1c" stroke="#33ff66" strokeWidth="1.5" />
      <text y="4" textAnchor="middle" fill="#33ff66" fontSize="10" fontFamily="Share Tech Mono">
        {props.bodyName?.toUpperCase() ?? ""}
      </text>
      {valid && (
        <g style={{ filter: "drop-shadow(0 0 3px #33ff66)" }}>
          <ellipse
            cx={-c * scale}
            cy={0}
            rx={a * scale}
            ry={b * scale}
            fill="none"
            stroke="#33ff66"
            strokeWidth="1.5"
            transform={`rotate(${-argPe})`}
          />
          <g fill="#ffb000" fontSize="10" fontFamily="Share Tech Mono">
            <circle cx={pex} cy={pey} r="3" />
            <text x={pex + 5} y={pey - 4}>Pe</text>
            <circle cx={apx} cy={apy} r="3" />
            <text x={apx + 5} y={apy - 4}>Ap</text>
          </g>
          <circle cx={vx} cy={vy} r="4.5" fill="#fff" stroke="#33ff66" strokeWidth="2" />
        </g>
      )}
      {!valid && (
        <text y="118" textAnchor="middle" fill="#ffb000" fontSize="12" fontFamily="Share Tech Mono">
          {ecc >= 1 ? "ESCAPE TRAJECTORY" : "NO ORBIT SOLUTION"}
        </text>
      )}
    </svg>
  );
}

// ---------- CRT overlay ----------

export function CRTOverlay(props: { enabled: boolean }) {
  return <div className={`crt-overlay ${props.enabled ? "" : "off"}`} aria-hidden />;
}
