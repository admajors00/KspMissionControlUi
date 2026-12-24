import { useEffect, useRef, useState } from "react";
import { type CanvasLabel, writeLabels } from "../../ui/canvasLabels";
import { type Basis, type Vec3, project } from "../../ui/navballMath";
import type { GroundTrack } from "../../../shared/domain/orbit";
import { type OrbitMark, cameraBasis, isHidden, surfacePoint } from "./orbit3d";

const GREEN = "#33ff66";
const AMBER = "#ffb000";
const NODE = "#ff8c1a";
const DRAFT = "#ffffff";
const TARGET = "#ff6fd8";
/** Bodies as they'll be, and the SOI changes. */
const GHOST = "#9fd0ff";
const HEIGHT = 360;
const ELEVATION = 25;

/** A body or another craft on its orbit. */
export interface MapItem {
  kind: "body" | "craft";
  label: string;
  color: string;
  pos: Vec3;
  path: Vec3[];
  /** What it goes round. */
  around: Vec3;
  /** Bodies: their size (m). */
  radius?: number;
}

/** What the map shows: positions in metres from the body's centre (see orbit3d.ts). */
export interface OrbitScene {
  bodyName: string;
  bodyRadius: number;
  atmosphere?: number;
  /** Inertial longitude of the prime meridian. */
  spin: number;
  orbit?: Vec3[];
  marks: OrbitMark[];
  /** The orbits planned maneuver nodes make; `draft` is the one being drawn up, not yet sent. */
  plans: { path: Vec3[]; draft: boolean }[];
  /** The rest of the current path, past an SOI change, before any node. */
  coast: Vec3[][];
  nodes: { pos: Vec3; label: string; draft: boolean }[];
  /** Bodies where they'll be when the craft meets them. */
  ghosts: { pos: Vec3; radius: number; label: string }[];
  /** Where the path changes sphere of influence (or ends on another body). */
  changes: { pos: Vec3; label: string }[];
  /** Where the craft and its target are when closest. */
  approach?: { craft: Vec3; target: Vec3; label: string; /** Near enough to matter: marked brightly. */ close: boolean };
  craft?: { pos: Vec3; label: string };
  track?: GroundTrack;
  landmarks: { label: string; lat: number; lon: number }[];
  items: MapItem[];
  /** The radius that must fit at zoom 1. */
  extent: number;
  /** The radius that takes in every item. */
  everything: number;
}

interface View {
  azimuth: number;
  elevation: number;
  zoom: number;
}

/**
 * A wireframe globe with the orbits round it. Drag turns the view, the wheel zooms. The view stays still in inertial
 * space, so orbits hold their place and the body turns under it. It starts facing the craft, and again when
 * `viewKey` changes.
 */
export function OrbitMapCanvas({ scene, viewKey, label }: { scene: OrbitScene; viewKey: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<(View & { key: string }) | null>(null);
  const [size, setSize] = useState({ w: 0, dpr: 1 });

  // The starting view is fixed once there's a craft to face; until then it's only a guess.
  const start: View = { azimuth: (scene.craft ? (Math.atan2(scene.craft.pos[1], scene.craft.pos[0]) * 180) / Math.PI : 0) + 30, elevation: ELEVATION, zoom: 1 };
  const current = view?.key === viewKey ? view : start;
  const ready = !!scene.craft || scene.items.length > 0;
  // after every render: fixes the view the first time a craft is there to face (the check stops it repeating)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (ready && view?.key !== viewKey) setView({ ...start, key: viewKey });
  });

  const wholeView = scene.extent / scene.everything;
  const change = useRef<(f: (v: View) => Partial<View>) => void>(() => {});
  change.current = (f) =>
    setView((v) => {
      const from = v?.key === viewKey ? v : start;
      const next = { ...from, ...f(from), key: viewKey };
      next.elevation = Math.max(-90, Math.min(90, next.elevation));
      next.zoom = Math.max(Math.min(1, wholeView) / 2, Math.min(Math.max(4, (4 * scene.extent) / scene.bodyRadius), next.zoom));
      return next;
    });

  useEffect(() => {
    const c = canvas.current!;
    const measure = () => setSize({ w: c.clientWidth, dpr: window.devicePixelRatio || 1 });
    const seen = new ResizeObserver(measure);
    seen.observe(c);
    // React's onWheel is passive, and the page mustn't scroll while zooming
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const pixels = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 33 : e.deltaY;
      change.current((v) => ({ zoom: v.zoom * Math.exp(-pixels * 0.0015) }));
    };
    c.addEventListener("wheel", wheel, { passive: false });
    return () => {
      seen.disconnect();
      c.removeEventListener("wheel", wheel);
    };
  }, []);

  useEffect(() => {
    const c = canvas.current!;
    if (!size.w) return;
    const w = Math.round(size.w * size.dpr), h = Math.round(HEIGHT * size.dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const g = c.getContext("2d")!;
    g.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    drawScene(g, size.w, HEIGHT, scene, current);
  });

  return (
    <>
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        style={{ display: "block", width: "100%", height: HEIGHT, touchAction: "none", cursor: "grab" }}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const { movementX, movementY } = e;
          change.current((v) => ({ azimuth: v.azimuth - movementX * 0.4, elevation: v.elevation + movementY * 0.4 }));
        }}
      />
      <div className="u-display-flex u-gap-6px u-justify-content-flex-end">
        <button type="button" className="chip" aria-label="Zoom out" onClick={() => change.current((v) => ({ zoom: v.zoom / 1.4 }))}>−</button>
        <button type="button" className="chip" aria-label="Zoom in" onClick={() => change.current((v) => ({ zoom: v.zoom * 1.4 }))}>+</button>
        <button type="button" className="chip" title="Zoom to take in every orbit shown" onClick={() => change.current(() => ({ zoom: wholeView }))}>FIT ALL</button>
        <button type="button" className="chip" title="Face the craft, whole orbit in view" onClick={() => setView({ ...start, key: viewKey })}>RESET VIEW</button>
      </div>
    </>
  );
}

// ---------- drawing ----------

type Pen = { color: string; width: number; alpha: number; dash?: number[] };
type Seen = { x: number; y: number; z: number };

function drawScene(g: CanvasRenderingContext2D, w: number, h: number, s: OrbitScene, v: View) {
  const basis: Basis = cameraBasis(v.azimuth, v.elevation);
  const scale = ((Math.min(w, h) / 2 - 18) / s.extent) * v.zoom;
  const R = s.bodyRadius;
  const see = (p: Vec3): Seen => project(basis, p);
  const sx = (p: Seen) => w / 2 + p.x * scale;
  const sy = (p: Seen) => h / 2 - p.y * scale;
  const onSurface = (lat: number, lon: number) => see(surfacePoint(lat, lon, s.spin, R));

  /** Draw a line, with a pen chosen per stretch (null: not drawn). */
  const line = (pts: Seen[], pen: (mid: Seen, i: number) => Pen | null) => {
    let now: Pen | null = null;
    const flush = () => now && g.stroke();
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const next = pen({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, i);
      if (next !== now) {
        flush();
        now = next;
        if (next) {
          g.strokeStyle = next.color;
          g.lineWidth = next.width;
          g.globalAlpha = next.alpha;
          g.setLineDash(next.dash ?? []);
          g.beginPath();
          g.moveTo(sx(a), sy(a));
        }
      }
      if (next) g.lineTo(sx(b), sy(b));
    }
    flush();
    g.globalAlpha = 1;
    g.setLineDash([]);
  };
  const dot = (p: Seen, r: number, color: string, text?: string, priority = 0) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(sx(p), sy(p), r, 0, Math.PI * 2);
    g.fill();
    if (text) labels.push({ text, color, x: sx(p), y: sy(p), gap: r, alpha: g.globalAlpha, priority });
  };
  const labels: CanvasLabel[] = [];
  const write = () => writeLabels(g, labels, [{ x: 4, y: 14, w: g.measureText(s.bodyName.toUpperCase()).width }]);
  const diamond = (p: Seen, r: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(sx(p), sy(p) - r);
    g.lineTo(sx(p) + r, sy(p));
    g.lineTo(sx(p), sy(p) + r);
    g.lineTo(sx(p) - r, sy(p));
    g.closePath();
    g.fill();
  };
  const disc = (radius: number) => {
    g.beginPath();
    g.arc(w / 2, h / 2, radius * scale, 0, Math.PI * 2);
  };

  g.clearRect(0, 0, w, h);
  g.font = '12px "Share Tech Mono", monospace';

  // --- the body
  if (s.atmosphere) {
    disc(R + s.atmosphere);
    g.fillStyle = "rgba(80,160,255,0.10)";
    g.fill();
    g.strokeStyle = "rgba(80,160,255,0.35)";
    g.lineWidth = 1;
    g.stroke();
  }
  const small = R * scale < 12; // too far away for a grid
  disc(Math.max(R, 3 / scale));
  g.fillStyle = "#08210f";
  g.fill();
  g.strokeStyle = GREEN;
  g.lineWidth = 1.5;
  g.stroke();

  const grid: Pen = { color: GREEN, width: 1, alpha: 0.22 };
  const zero: Pen = { color: GREEN, width: 1.2, alpha: 0.55 }; // equator and prime meridian
  const front = (pen: Pen) => (mid: Seen) => (mid.z > 0 ? pen : null);
  const range = (from: number, to: number, step: number) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
  if (!small) for (const lat of range(-60, 60, 30)) line(range(-180, 180, 5).map((lon) => onSurface(lat, lon)), front(lat === 0 ? zero : grid));
  if (!small) for (const lon of range(-180, 150, 30)) line(range(-90, 90, 5).map((lat) => onSurface(lat, lon)), front(lon === 0 ? zero : grid));

  // --- on the surface
  if (s.track && !small) {
    const { points, impact } = s.track;
    const laps: Pen[] = [0.95, 0.6, 0.4, 0.3, 0.25].map((alpha, i) => ({ color: AMBER, width: i ? 1.2 : 1.8, alpha }));
    const pts = points.map((p) => onSurface(p.lat, p.lon));
    line(pts, (mid, i) => (mid.z > 0 ? laps[Math.min(points[i].lap, laps.length - 1)] : null));
    const last = pts[pts.length - 1];
    if (impact && last.z > 0) dot(last, 3.5, "#ff4a3a", "IMPACT", 3);
  }
  if (!small) for (const m of s.landmarks) {
    const p = onSurface(m.lat, m.lon);
    if (p.z > 0) dot(p, 2, "#9fd8ff", m.label);
  }

  // --- orbits
  const ring = (path: Vec3[], color: string, strength: number, dash?: number[]) => {
    const near: Pen = { color, width: 1.8 * strength, alpha: strength, dash };
    const beyond: Pen = { color, width: 1.3 * strength, alpha: 0.6 * strength, dash };
    const hidden: Pen = { color, width: 1, alpha: 0.3 * strength, dash: [3, 4] };
    line(path.map(see), (mid) => (isHidden(mid, R) ? hidden : mid.z < 0 ? beyond : near));
  };
  /** Pixels between an item and what it goes round: too few, and it's lost in it. */
  const apart = (i: MapItem) => scale * Math.hypot(i.pos[0] - i.around[0], i.pos[1] - i.around[1], i.pos[2] - i.around[2]);
  const items = s.items.filter((i) => i.kind === "craft" || apart(i) > 8);
  for (const i of items) if (apart(i) > 8) ring(i.path, i.color, i.kind === "body" ? 0.6 : 0.85);
  for (const gh of s.ghosts) {
    // a body as it will be: an outline, and its name with when
    const p = see(gh.pos);
    g.globalAlpha = 0.7;
    g.strokeStyle = GHOST;
    g.lineWidth = 1.2;
    g.setLineDash([3, 3]);
    g.beginPath();
    g.arc(sx(p), sy(p), Math.max(4, gh.radius * scale), 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    labels.push({ text: gh.label, color: GHOST, x: sx(p), y: sy(p), gap: Math.max(4, gh.radius * scale), alpha: 0.8, priority: 1.5 });
    g.globalAlpha = 1;
  }
  if (s.orbit) ring(s.orbit, GREEN, 1);
  for (const c of s.coast) ring(c, GREEN, 0.75, [8, 4]);
  for (const p of s.plans) ring(p.path, p.draft ? DRAFT : NODE, 0.9, p.draft ? [6, 4] : undefined);
  for (const i of items) {
    const p = see(i.pos);
    g.globalAlpha = isHidden(p, R) ? 0.4 : 1;
    if (i.kind === "body") dot(p, Math.max(3, i.radius! * scale), i.color, i.label.toUpperCase(), 2);
    else dot(p, 3.5, i.color, i.label, 4);
  }
  for (const m of s.marks) {
    const p = see(m.pos);
    g.globalAlpha = isHidden(p, R) ? 0.35 : 1;
    dot(p, 3, m.label === "AN" || m.label === "DN" ? "#7fd0ff" : AMBER, m.label, 1);
  }
  for (const c of s.changes) {
    const p = see(c.pos);
    g.globalAlpha = isHidden(p, R) ? 0.4 : 1;
    g.strokeStyle = GHOST;
    g.lineWidth = 1.5;
    g.strokeRect(sx(p) - 3.5, sy(p) - 3.5, 7, 7);
    labels.push({ text: c.label, color: GHOST, x: sx(p), y: sy(p), gap: 4, alpha: g.globalAlpha, priority: 3 });
  }
  for (const n of s.nodes) {
    const p = see(n.pos);
    g.globalAlpha = isHidden(p, R) ? 0.45 : 1;
    diamond(p, 5, n.draft ? DRAFT : NODE);
    labels.push({ text: n.label, color: n.draft ? DRAFT : NODE, x: sx(p), y: sy(p), gap: 5, alpha: g.globalAlpha, priority: 4.5 });
  }
  if (s.approach) {
    // where the craft will be (ring) and the target (dot) at their closest, joined; dim when they stay far apart
    const a = see(s.approach.craft), t = see(s.approach.target);
    const strength = (s.approach.close ? 1 : 0.8) * (isHidden(a, R) ? 0.5 : 1);
    line([a, t], () => ({ color: TARGET, width: 1.2, alpha: strength, dash: [2, 3] }));
    g.globalAlpha = strength;
    g.strokeStyle = s.approach.close ? DRAFT : TARGET;
    g.lineWidth = s.approach.close ? 2 : 1.5;
    g.beginPath();
    g.arc(sx(a), sy(a), s.approach.close ? 6 : 5, 0, Math.PI * 2);
    g.stroke();
    if (s.approach.close) {
      g.beginPath();
      g.arc(sx(a), sy(a), 10, 0, Math.PI * 2);
      g.stroke();
    }
    g.globalAlpha = strength;
    dot(t, 3, TARGET, s.approach.label, 4.8);
  }
  if (s.craft) {
    const p = see(s.craft.pos);
    g.globalAlpha = isHidden(p, R) ? 0.45 : 1;
    dot(p, 4.5, "#ffffff", s.craft.label, 5);
    g.strokeStyle = GREEN;
    g.lineWidth = 2;
    g.stroke();
  }
  write();
  g.globalAlpha = 1;
  g.fillStyle = GREEN;
  g.fillText(s.bodyName.toUpperCase(), 4, 14);
}
