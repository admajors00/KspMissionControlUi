import { useStore } from "zustand";
import { useNumbers, useService } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { toLocalMetres } from "./drive";
import { radiusOf, tripRecorder } from "./TripRecorder";

/** Breadcrumb trail since the trip reset, north up, with the craft's heading. */
export function TrackPanel() {
  const { track, body } = useStore(useService(tripRecorder).store);
  const { hdg } = useNumbers({ hdg: K.heading });
  const r = radiusOf(body);
  const W = 260;
  if (track.length === 0) return <div className="screen amber">NO POSITION YET — DRIVE TO DRAW A TRACK</div>;
  const origin = track[0];
  const pts = track.map((p) => toLocalMetres(origin, p, r));
  const last = pts[pts.length - 1];
  const extent = Math.max(50, ...pts.map(([e, n]) => Math.max(Math.abs(e - last[0]), Math.abs(n - last[1])))) * 1.15;
  const scale = W / 2 / extent;
  const xy = ([e, n]: [number, number]) => [(e - last[0]) * scale, -(n - last[1]) * scale] as const;
  const path = pts.map((p, i) => `${i ? "L" : "M"} ${xy(p)[0].toFixed(1)} ${xy(p)[1].toFixed(1)}`).join(" ");
  const bar = niceBar(extent * 0.5);
  const start = xy(pts[0]);
  const h = hdg ?? 0;
  return (
    <svg className="track" viewBox={`${-W / 2} ${-W / 2} ${W} ${W}`} width="100%" role="img" aria-label="Track since trip reset, north up">
      <line x1={0} x2={0} y1={-W / 2} y2={W / 2} className="track-grid" />
      <line y1={0} y2={0} x1={-W / 2} x2={W / 2} className="track-grid" />
      <path d={path} className="track-path" />
      <circle cx={start[0]} cy={start[1]} r={3.5} className="track-start" />
      <path d="M 0 -9 L 6 7 L 0 3 L -6 7 Z" transform={`rotate(${h})`} className="track-craft" />
      <text x={-W / 2 + 6} y={-W / 2 + 14} className="track-text">N ↑</text>
      <g transform={`translate(${-W / 2 + 8} ${W / 2 - 12})`}>
        <line x1={0} x2={bar * scale} y1={0} y2={0} className="track-scale" />
        <text x={0} y={-4} className="track-text">{bar >= 1000 ? `${bar / 1000} km` : `${bar} m`}</text>
      </g>
    </svg>
  );
}

function niceBar(max: number): number {
  const steps = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
  return [...steps].reverse().find((s) => s <= max) ?? 10;
}
