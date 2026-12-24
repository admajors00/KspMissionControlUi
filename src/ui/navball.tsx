import { useEffect, useRef } from "react";
import { Basis, NavMarker, angleDelta, basisFromTelemachus, dirFromLatLon, project } from "./navballMath";

/** Control input shown on the gauges, -1..1 each. */
export interface StickInput {
  pitch: number;
  yaw: number;
  roll: number;
}

const RES = 240; // internal pixel size of the shaded ball; scaled up to fit
const SKY = [58, 128, 196];
const GROUND = [158, 94, 42];
const DEG = 180 / Math.PI;

const COMPASS: Record<number, string> = { 0: "N", 90: "E", 180: "S", 270: "W" };

/** Precomputed view directions for every pixel of the ball's face (unit disc, y up). */
const FACE = (() => {
  const xs: number[] = [], ys: number[] = [], zs: number[] = [], idx: number[] = [];
  const c = (RES - 1) / 2;
  for (let py = 0; py < RES; py++) {
    for (let px = 0; px < RES; px++) {
      const x = (px - c) / c, y = -(py - c) / c;
      const r2 = x * x + y * y;
      if (r2 > 1) continue;
      xs.push(x);
      ys.push(y);
      zs.push(Math.sqrt(1 - r2));
      idx.push((py * RES + px) * 4);
    }
  }
  return { x: Float32Array.from(xs), y: Float32Array.from(ys), z: Float32Array.from(zs), idx: Uint32Array.from(idx) };
})();

function shadeBall(img: ImageData, b: Basis) {
  const { x, y, z, idx } = FACE;
  const d = img.data;
  const pxDeg = DEG / ((RES - 1) / 2); // degrees per pixel at the centre of the ball
  for (let i = 0; i < idx.length; i++) {
    const zx = z[i], xx = x[i], yy = y[i];
    const dn = b.f[0] * zx + b.r[0] * xx + b.t[0] * yy;
    const de = b.f[1] * zx + b.r[1] * xx + b.t[1] * yy;
    const du = b.f[2] * zx + b.r[2] * xx + b.t[2] * yy;
    const lat = Math.asin(du > 1 ? 1 : du < -1 ? -1 : du) * DEG;
    const lon = Math.atan2(de, dn) * DEG;
    const base = du >= 0 ? SKY : GROUND;
    // Line widths in degrees, widened toward the limb where the sphere is foreshortened.
    const px = pxDeg / Math.max(zx, 0.25);
    const latLine = Math.abs(lat - Math.round(lat / 10) * 10);
    const horizon = Math.abs(lat);
    const coslat = Math.cos(lat / DEG);
    const lonLine = Math.abs(lon - Math.round(lon / 30) * 30) * coslat;
    const lonMinor = Math.abs(lon - Math.round(lon / 10) * 10) * coslat;
    let w = 0;
    w = Math.max(w, cover(latLine, 0.35 * px) * 0.55);
    if (Math.abs(lat) < 80) w = Math.max(w, cover(lonLine, 0.35 * px) * 0.45);
    // short 10° heading ticks along the horizon
    if (horizon < 2.5) w = Math.max(w, cover(lonMinor, 0.3 * px) * 0.5);
    w = Math.max(w, cover(horizon, 0.9 * px));
    // light from upper left, darker toward the limb
    const shade = 0.5 + 0.5 * zx + 0.12 * (yy - xx) * zx;
    const o = idx[i];
    d[o] = Math.min(255, (base[0] + (245 - base[0]) * w) * shade);
    d[o + 1] = Math.min(255, (base[1] + (245 - base[1]) * w) * shade);
    d[o + 2] = Math.min(255, (base[2] + (235 - base[2]) * w) * shade);
    d[o + 3] = 255;
  }
}

/** 1 inside a line of half-width `half`, fading to 0 over one pixel. */
function cover(dist: number, half: number): number {
  const v = 1 - (dist - half) / (half * 1.4 + 0.0001);
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

interface Att {
  heading: number;
  pitch: number;
  roll: number;
}

/**
 * KSP-style navball: a gimbal ball that turns about all three axes. The centre is where the nose points; the
 * yellow chevron stays fixed, like the vessel marker in KSP. Angles are Telemachus's n.heading / n.pitch /
 * n.roll (roll positive = left wing down). Optional `input` drives the control-input gauges (pitch left, yaw
 * below, roll above); `markers` draws prograde, normal, radial, maneuver and target markers; `speed` adds KSP's speed readout.
 */
export function Navball(props: {
  heading?: number;
  pitch?: number;
  roll?: number;
  size?: number;
  input?: StickInput;
  markers?: NavMarker[];
  speed?: { mode: string; value?: number };
}) {
  const size = props.size ?? 260;
  const canvas = useRef<HTMLCanvasElement>(null);
  const target = useRef<Att>({ heading: 0, pitch: 0, roll: 0 });
  target.current = { heading: props.heading ?? 0, pitch: props.pitch ?? 0, roll: props.roll ?? 0 };
  const ball = size * 0.8;
  const markers = useRef<{ list: NavMarker[]; ver: number }>({ list: [], ver: 0 });
  const sig = (props.markers ?? []).map((m) => `${m.kind}:${m.dir.map((x) => x.toFixed(3)).join(",")}`).join("|");
  const lastSig = useRef("");
  if (sig !== lastSig.current) {
    lastSig.current = sig;
    markers.current = { list: props.markers ?? [], ver: markers.current.ver + 1 };
  }

  useEffect(() => {
    const c = canvas.current!;
    const off = document.createElement("canvas");
    off.width = off.height = RES;
    const octx = off.getContext("2d")!;
    const img = octx.createImageData(RES, RES);
    const cur: Att = { ...target.current };
    let last = performance.now();
    let drawn: Att | null = null;
    let drawnVer = -1;
    let raf = 0;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const px = Math.round(ball * dpr);
      if (c.width !== px || c.height !== px) {
        c.width = c.height = px;
        drawn = null;
      }
      const b = basisFromTelemachus(cur.heading, cur.pitch, cur.roll);
      shadeBall(img, b);
      octx.putImageData(img, 0, 0);
      const g = c.getContext("2d")!;
      g.clearRect(0, 0, px, px);
      g.save();
      g.beginPath();
      g.arc(px / 2, px / 2, px / 2, 0, Math.PI * 2);
      g.clip();
      g.imageSmoothingEnabled = true;
      g.drawImage(off, 0, 0, px, px);
      drawLabels(g, b, px, dpr);
      drawMarkers(g, b, px, dpr, markers.current.list);
      g.restore();
      drawn = { ...cur };
      drawnVer = markers.current.ver;
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const t = target.current;
      // Ease toward the latest telemetry so the ball turns smoothly between pushes (~4 Hz).
      const k = Math.min(1, dt * 10);
      cur.heading = (cur.heading + angleDelta(cur.heading, t.heading) * k + 360) % 360;
      cur.pitch += (t.pitch - cur.pitch) * k;
      cur.roll += angleDelta(cur.roll, t.roll) * k;
      if (
        drawn &&
        Math.abs(angleDelta(drawn.heading, cur.heading)) < 0.02 &&
        Math.abs(drawn.pitch - cur.pitch) < 0.02 &&
        Math.abs(angleDelta(drawn.roll, cur.roll)) < 0.02 &&
        drawnVer === markers.current.ver
      )
        return;
      draw();
    };
    draw();
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [ball]);

  const hdg = Math.round((((props.heading ?? 0) % 360) + 360) % 360);
  const inp = props.input;
  const H = size * (props.speed ? 1.2 : 1.1);
  const cx = size / 2;
  const cy = size * 0.1 + size / 2;
  const R = ball / 2;
  return (
    <div
      className="navball"
      style={{ width: size, height: H }}
      role="img"
      aria-label={`Navball: heading ${hdg}, pitch ${(props.pitch ?? 0).toFixed(0)}, roll ${(props.roll ?? 0).toFixed(0)}`}
    >
      <canvas ref={canvas} style={{ position: "absolute", left: cx - R, top: cy - R, width: ball, height: ball, borderRadius: "50%" }} />
      <svg width={size} height={H} viewBox={`0 0 ${size} ${H}`} className="u-position-absolute u-inset-0" aria-hidden>
        {/* bezel */}
        <circle cx={cx} cy={cy} r={R + 5} fill="none" stroke="#0b0d0c" strokeWidth="10" />
        <circle cx={cx} cy={cy} r={R + 10} fill="none" stroke="#3b4145" strokeWidth="2" />
        <circle cx={cx} cy={cy} r={R} fill="none" stroke="rgba(0,0,0,0.6)" strokeWidth="2" />
        {/* heading readout */}
        <g transform={`translate(${cx},${size * 0.055})`}>
          <rect x={-34} y={-13} width={68} height={24} rx={3} fill="#050505" stroke="#3b4145" />
          <text y={5} textAnchor="middle" fill="#7fd96a" fontSize="17" fontFamily="DSEG7, monospace">
            {String(hdg).padStart(3, "0")}
          </text>
          <path d={`M -6 ${13} L 0 ${20} L 6 ${13}`} fill="#ffb000" />
        </g>
        {props.speed && (
          <g transform={`translate(${cx},${H - size * 0.035})`}>
            <rect x={-62} y={-12} width={124} height={22} rx={3} fill="#050505" stroke="#3b4145" />
            <text x={-56} y={4} fill="#ffb000" fontSize="11" fontFamily="Share Tech Mono, monospace">
              {props.speed.mode}
            </text>
            <text x={56} y={5} textAnchor="end" fill="#7fd96a" fontSize="14" fontFamily="DSEG7, monospace">
              {props.speed.value === undefined || !Number.isFinite(props.speed.value) ? "----" : props.speed.value.toFixed(1)}
            </text>
          </g>
        )}
        {/* fixed vessel marker (KSP's yellow chevron) */}
        <g transform={`translate(${cx},${cy})`} stroke="#ffb000" strokeWidth={size / 70} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d={`M ${-R * 0.42} 0 H ${-R * 0.16} L 0 ${R * 0.14} L ${R * 0.16} 0 H ${R * 0.42}`} />
          <circle r={size / 90} fill="#ffb000" />
        </g>
        {inp && <InputGauges inp={inp} cx={cx} cy={cy} R={R} />}
      </svg>
    </div>
  );
}

/** Pitch (left), yaw (bottom) and roll (top arc) control-input gauges with a sliding pointer. */
function InputGauges({ inp, cx, cy, R }: { inp: StickInput; cx: number; cy: number; R: number }) {
  const L = R * 0.55;
  const on = (v: number) => (Math.abs(v) > 1e-3 ? "#ffb000" : "#6b6f72");
  const arc = (a: number) => [cx + Math.sin(a) * (R + 16), cy - Math.cos(a) * (R + 16)];
  const [ax0, ay0] = arc(-0.5), [ax1, ay1] = arc(0.5);
  const [rx, ry] = arc(inp.roll * 0.5);
  return (
    <g>
      {/* pitch: left, up = pitch up */}
      <line x1={cx - R - 16} y1={cy - L} x2={cx - R - 16} y2={cy + L} stroke="#2a2e31" strokeWidth="5" strokeLinecap="round" />
      <path d={`M ${cx - R - 11} ${cy - inp.pitch * L} l 7 -5 v 10 z`} fill={on(inp.pitch)} />
      {/* yaw: bottom, right = yaw right */}
      <line x1={cx - L} y1={cy + R + 16} x2={cx + L} y2={cy + R + 16} stroke="#2a2e31" strokeWidth="5" strokeLinecap="round" />
      <path d={`M ${cx + inp.yaw * L} ${cy + R + 10} l -5 -7 h 10 z`} fill={on(inp.yaw)} />
      {/* roll: top arc, right = roll right */}
      <path d={`M ${ax0} ${ay0} A ${R + 16} ${R + 16} 0 0 1 ${ax1} ${ay1}`} fill="none" stroke="#2a2e31" strokeWidth="5" strokeLinecap="round" />
      <circle cx={rx} cy={ry} r="4.5" fill={on(inp.roll)} />
    </g>
  );
}

function drawLabels(g: CanvasRenderingContext2D, b: Basis, px: number, dpr: number) {
  const R = px / 2;
  const put = (lat: number, lon: number, text: string, size: number, color: string) => {
    const p = project(b, dirFromLatLon(lat, lon));
    if (p.z < 0.25) return;
    // orient the text along the local "up" (toward the zenith) on the ball
    const q = project(b, dirFromLatLon(Math.min(89.9, lat + 1), lon));
    const ang = Math.atan2(-(q.y - p.y), q.x - p.x) + Math.PI / 2;
    g.save();
    g.globalAlpha = Math.min(1, (p.z - 0.25) * 3);
    g.translate(R + p.x * R, R - p.y * R);
    g.rotate(ang);
    g.scale(Math.max(0.35, p.z), 1); // squash toward the limb, like a printed ball
    g.font = `bold ${size * dpr}px "Share Tech Mono", monospace`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = 3 * dpr;
    g.strokeStyle = "rgba(0,0,0,0.55)";
    g.strokeText(text, 0, 0);
    g.fillStyle = color;
    g.fillText(text, 0, 0);
    g.restore();
  };
  for (let lon = 0; lon < 360; lon += 30) {
    const label = COMPASS[lon] ?? String(lon);
    put(4.5, lon, label, COMPASS[lon] ? 15 : 10, COMPASS[lon] ? "#fff6c8" : "#f2f2ea");
  }
  for (const lon of [0, 90, 180, 270]) {
    for (const lat of [-60, -30, 30, 60]) put(lat, lon + 4, String(Math.abs(lat)), 10, "#f2f2ea");
  }
}

const MARKER_COLOR: Record<NavMarker["kind"], string> = {
  prograde: "#d6e43a",
  retrograde: "#d6e43a",
  normal: "#d65cf0",
  antinormal: "#d65cf0",
  radialOut: "#46d6ea",
  radialIn: "#46d6ea",
  maneuver: "#7088ff",
  target: "#ff5fa8",
  antitarget: "#ff5fa8",
};

/** KSP's marker glyphs, drawn flat at each marker's spot on the visible face of the ball. */
function drawMarkers(g: CanvasRenderingContext2D, b: Basis, px: number, dpr: number, list: NavMarker[]) {
  const R = px / 2;
  const s = px * 0.05; // glyph radius
  for (const m of list) {
    const p = project(b, m.dir);
    if (p.z < 0.05) continue; // behind the ball
    const x = R + p.x * R, y = R - p.y * R;
    g.save();
    g.translate(x, y);
    g.globalAlpha = Math.min(1, p.z * 4);
    g.lineCap = "round";
    g.lineJoin = "round";
    const color = MARKER_COLOR[m.kind];
    const stroke = (w: number, path: () => void) => {
      // dark outline first so the glyph reads on both sky and ground
      g.beginPath();
      path();
      g.strokeStyle = "rgba(0,0,0,0.75)";
      g.lineWidth = w + 2.5 * dpr;
      g.stroke();
      g.beginPath();
      path();
      g.strokeStyle = color;
      g.lineWidth = w;
      g.stroke();
    };
    const w = 2.2 * dpr;
    const ring = () => g.arc(0, 0, s * 0.55, 0, Math.PI * 2);
    const spoke = (a: number, r0: number, r1: number) => {
      g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    };
    const dotAt = () => {
      g.beginPath();
      g.arc(0, 0, 1.8 * dpr, 0, Math.PI * 2);
      g.fillStyle = color;
      g.fill();
    };
    switch (m.kind) {
      case "prograde": // circle, centre dot, ticks up / left / right
        stroke(w, () => {
          ring();
          for (const a of [-Math.PI / 2, Math.PI, 0]) spoke(a, s * 0.55, s);
        });
        dotAt();
        break;
      case "retrograde": // circle with an X, ticks down-left / down-right / up
        stroke(w, () => {
          ring();
          for (const a of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) spoke(a, 0, s * 0.55);
          for (const a of [(3 * Math.PI) / 4, Math.PI / 4, -Math.PI / 2]) spoke(a, s * 0.55, s);
        });
        break;
      case "normal": // triangle with a centre dot
      case "antinormal": {
        // anti-normal: same triangle with spokes from its corners
        const tri = () => {
          for (let i = 0; i < 3; i++) {
            const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3;
            const fx = Math.cos(a) * s * 0.62, fy = Math.sin(a) * s * 0.62;
            if (i === 0) g.moveTo(fx, fy);
            else g.lineTo(fx, fy);
          }
          g.closePath();
        };
        stroke(w, () => {
          tri();
          if (m.kind === "antinormal") for (let i = 0; i < 3; i++) spoke(-Math.PI / 2 + (i * 2 * Math.PI) / 3, s * 0.62, s * 1.05);
        });
        if (m.kind === "normal") dotAt();
        break;
      }
      case "radialOut": // circle with four spokes pointing out
        stroke(w, () => {
          ring();
          for (let i = 0; i < 4; i++) spoke(Math.PI / 4 + (i * Math.PI) / 2, s * 0.55, s);
        });
        dotAt();
        break;
      case "radialIn": // circle with four spokes pointing in
        stroke(w, () => {
          ring();
          for (let i = 0; i < 4; i++) spoke(Math.PI / 4 + (i * Math.PI) / 2, s * 0.15, s * 0.55);
        });
        break;
      case "maneuver": // three prongs round a centre dot, each ending in a bar
        stroke(w * 1.2, () => {
          for (let i = 0; i < 3; i++) {
            const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3;
            spoke(a, s * 0.3, s * 0.85);
            g.moveTo(Math.cos(a - 0.5) * s * 0.85, Math.sin(a - 0.5) * s * 0.85);
            g.arc(0, 0, s * 0.85, a - 0.5, a + 0.5);
          }
        });
        dotAt();
        break;
      case "target": // broken ring with a centre dot
        stroke(w, () => {
          for (let i = 0; i < 4; i++) {
            const a = (i * Math.PI) / 2;
            g.moveTo(Math.cos(a - 0.45) * s * 0.7, Math.sin(a - 0.45) * s * 0.7);
            g.arc(0, 0, s * 0.7, a - 0.45, a + 0.45);
          }
        });
        dotAt();
        break;
      case "antitarget": // three spokes round a centre dot
        stroke(w, () => {
          for (let i = 0; i < 3; i++) spoke(Math.PI / 2 + (i * 2 * Math.PI) / 3, s * 0.35, s * 0.9);
        });
        dotAt();
        break;
    }
    g.restore();
  }
}
