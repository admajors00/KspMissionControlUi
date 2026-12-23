/** Draws the ground track map: an equirectangular map, longitude -180..180 across and latitude 90..-90 down. */
import type { GroundTrack } from "../../../shared/domain/orbit";
import type { LatLon } from "../../core/links/types";
import { type CanvasLabel, writeLabels } from "../../ui/canvasLabels";
import { splitAtSeam } from "./groundMap";
import { type HeightGrid, heightRange, reliefColor } from "./terrain";

const GREEN = "#33ff66";
const AMBER = "#ffb000";
const RED = "#ff4a3a";
const GRID = "rgba(51,255,102,0.18)";
const GRID_ZERO = "rgba(51,255,102,0.45)";

/** Something marked on the map. */
export interface GroundMarker extends LatLon {
  label: string;
  color: string;
  kind: "craft" | "site" | "waypoint";
}

/** What the map shows. */
export interface GroundScene {
  body: string;
  terrain?: HeightGrid;
  /** Where the followed craft has been, oldest first. */
  trail: LatLon[];
  /** Where it is going. */
  track?: GroundTrack;
  craft?: LatLon & { label: string };
  landing?: LatLon & { label: string };
  markers: GroundMarker[];
}

/** The relief as a small image, one pixel per cell, to be stretched over the map. */
export function reliefImage(grid: HeightGrid): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = grid.cols;
  c.height = grid.rows;
  const g = c.getContext("2d");
  if (!g) return c;
  const img = g.createImageData(grid.cols, grid.rows);
  const range = heightRange(grid);
  for (let i = 0; i < grid.loaded * grid.cols; i++) {
    const [r, gr, b] = reliefColor(grid.heights[i], grid.ocean, range);
    img.data.set([r, gr, b, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  return c;
}

export function drawGroundMap(g: CanvasRenderingContext2D, w: number, h: number, s: GroundScene, relief: HTMLCanvasElement | null): void {
  const x = (lon: number) => ((lon + 180) / 360) * w;
  const y = (lat: number) => ((90 - lat) / 180) * h;
  const labels: CanvasLabel[] = [];

  g.fillStyle = "#031b08";
  g.fillRect(0, 0, w, h);
  if (relief) {
    g.imageSmoothingEnabled = true;
    g.globalAlpha = 0.85;
    g.drawImage(relief, 0, 0, w, h);
    g.globalAlpha = 1;
  }

  // the graticule, every 30°, with the equator and prime meridian brighter
  g.lineWidth = 1;
  for (let lon = -150; lon <= 150; lon += 30) stroke(g, lon === 0 ? GRID_ZERO : GRID, [[x(lon), 0], [x(lon), h]]);
  for (let lat = -60; lat <= 60; lat += 30) stroke(g, lat === 0 ? GRID_ZERO : GRID, [[0, y(lat)], [w, y(lat)]]);
  g.font = '10px "Share Tech Mono", monospace';
  g.fillStyle = "rgba(51,255,102,0.55)";
  for (let lat = -60; lat <= 60; lat += 30) g.fillText(`${Math.abs(lat)}${lat > 0 ? "N" : lat < 0 ? "S" : ""}`, 3, y(lat) - 2);
  for (let lon = -120; lon <= 120; lon += 60) g.fillText(`${Math.abs(lon)}${lon > 0 ? "E" : lon < 0 ? "W" : ""}`, x(lon) + 2, h - 3);

  const path = (pts: readonly LatLon[], color: string, width: number, alpha: number, dash: number[] = []) => {
    g.globalAlpha = alpha;
    g.lineWidth = width;
    g.setLineDash(dash);
    for (const run of splitAtSeam(pts)) stroke(g, color, run.map((p) => [x(p.lon), y(p.lat)]));
    g.setLineDash([]);
    g.globalAlpha = 1;
  };

  path(s.trail, GREEN, 1.5, 0.7);
  if (s.track) {
    const laps = [0.95, 0.6, 0.4, 0.3, 0.25];
    const byLap = new Map<number, LatLon[]>();
    for (const p of s.track.points) {
      const lap = byLap.get(p.lap);
      if (lap) lap.push(p);
      else byLap.set(p.lap, [p]);
    }
    // each lap starts where the one before ended, so the line has no gaps
    let carry: LatLon | undefined;
    for (const [lap, pts] of byLap) {
      path(carry ? [carry, ...pts] : pts, AMBER, lap ? 1.2 : 1.8, laps[Math.min(lap, laps.length - 1)], lap ? [5, 4] : []);
      carry = pts.at(-1);
    }
  }

  g.font = '12px "Share Tech Mono", monospace';
  for (const m of s.markers) {
    const [px, py] = [x(m.lon), y(m.lat)];
    g.fillStyle = m.color;
    g.strokeStyle = m.color;
    if (m.kind === "craft") g.fillRect(px - 3.5, py - 3.5, 7, 7);
    else diamond(g, px, py, 5, m.kind === "site");
    labels.push({ text: m.label.toUpperCase(), color: m.color, x: px, y: py, gap: 5, alpha: 1, priority: m.kind === "craft" ? 3 : 2 });
  }
  if (s.landing) {
    const [px, py] = [x(s.landing.lon), y(s.landing.lat)];
    g.strokeStyle = RED;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(px, py, 7, 0, Math.PI * 2);
    g.moveTo(px - 11, py - 11);
    g.lineTo(px + 11, py + 11);
    g.moveTo(px + 11, py - 11);
    g.lineTo(px - 11, py + 11);
    g.stroke();
    labels.push({ text: s.landing.label, color: RED, x: px, y: py, gap: 9, alpha: 1, priority: 5 });
  }
  if (s.craft) {
    const [px, py] = [x(s.craft.lon), y(s.craft.lat)];
    g.fillStyle = GREEN;
    g.beginPath();
    g.arc(px, py, 4.5, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = GREEN;
    g.lineWidth = 1;
    g.beginPath();
    g.arc(px, py, 9, 0, Math.PI * 2);
    g.stroke();
    labels.push({ text: s.craft.label.toUpperCase(), color: GREEN, x: px, y: py, gap: 9, alpha: 1, priority: 6 });
  }

  g.font = '12px "Share Tech Mono", monospace';
  const title = s.body.toUpperCase();
  g.fillStyle = GREEN;
  g.fillText(title, 26, 14);
  writeLabels(g, labels, [{ x: 26, y: 14, w: g.measureText(title).width }], w);
}

function stroke(g: CanvasRenderingContext2D, color: string, pts: readonly (readonly [number, number])[]) {
  if (pts.length < 2) return;
  g.strokeStyle = color;
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (const [px, py] of pts.slice(1)) g.lineTo(px, py);
  g.stroke();
}

/** A site is a filled diamond, a waypoint an outline. */
function diamond(g: CanvasRenderingContext2D, px: number, py: number, r: number, filled: boolean) {
  g.beginPath();
  g.moveTo(px, py - r);
  g.lineTo(px + r, py);
  g.lineTo(px, py + r);
  g.lineTo(px - r, py);
  g.closePath();
  g.lineWidth = 1.5;
  if (filled) g.fill();
  else g.stroke();
}
