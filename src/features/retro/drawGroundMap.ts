/** Draws the ground track map: an equirectangular map, longitude -180..180 across and latitude 90..-90 down. */
import type { GroundTrack } from "../../../shared/domain/orbit";
import type { LatLon } from "../../core/links/types";
import { type CanvasLabel, writeLabels } from "../../ui/canvasLabels";
import { drawCloseUp } from "./drawCloseUp";
import { splitAtSeam } from "./groundMap";
import { AMBER, GREEN, type GroundScene, HALO, RED, craftMark, cross, outlined, stroke } from "./mapDrawing";

const GRID = "rgba(220,255,230,0.16)";
const GRID_ZERO = "rgba(220,255,230,0.4)";
/** The pictures under the lines, made once per change of terrain (see mapImages.ts). */
export interface MapImages {
  relief: HTMLCanvasElement | null;
  biomes: HTMLCanvasElement | null;
  closeUp: HTMLCanvasElement | null;
}

export function drawGroundMap(g: CanvasRenderingContext2D, w: number, h: number, s: GroundScene, img: MapImages): void {
  const x = (lon: number) => ((lon + 180) / 360) * w;
  const y = (lat: number) => ((90 - lat) / 180) * h;
  const labels: CanvasLabel[] = [];

  g.fillStyle = "#031b08";
  g.fillRect(0, 0, w, h);
  g.imageSmoothingEnabled = true;
  if (img.relief) g.drawImage(img.relief, 0, 0, w, h);
  if (img.biomes && s.showBiomes) {
    g.imageSmoothingEnabled = false; // crisp borders
    g.drawImage(img.biomes, 0, 0, w, h);
    g.imageSmoothingEnabled = true;
  }

  // the graticule, every 30°, with the equator and prime meridian brighter
  g.lineWidth = 1;
  for (let lon = -150; lon <= 150; lon += 30) stroke(g, lon === 0 ? GRID_ZERO : GRID, [[x(lon), 0], [x(lon), h]]);
  for (let lat = -60; lat <= 60; lat += 30) stroke(g, lat === 0 ? GRID_ZERO : GRID, [[0, y(lat)], [w, y(lat)]]);
  g.font = '10px "Share Tech Mono", monospace';
  const tick = (text: string, tx: number, ty: number) => outlined(g, text, tx, ty, "rgba(220,255,230,0.8)");
  for (let lat = -60; lat <= 60; lat += 30) tick(`${Math.abs(lat)}${lat > 0 ? "N" : lat < 0 ? "S" : ""}`, 3, y(lat) - 2);
  for (let lon = -120; lon <= 120; lon += 60) tick(`${Math.abs(lon)}${lon > 0 ? "E" : lon < 0 ? "W" : ""}`, x(lon) + 2, h - 3);

  const path = (pts: readonly LatLon[], color: string, width: number, alpha: number, dash: number[] = []) => {
    g.setLineDash(dash);
    for (const run of splitAtSeam(pts)) {
      const line = run.map((p): [number, number] => [x(p.lon), y(p.lat)]);
      g.globalAlpha = alpha * 0.8;
      g.lineWidth = width + 2;
      stroke(g, HALO, line);
      g.globalAlpha = alpha;
      g.lineWidth = width;
      stroke(g, color, line);
    }
    g.setLineDash([]);
    g.globalAlpha = 1;
  };

  path(s.trail, GREEN, 1.5, 0.85);
  if (s.track) {
    const laps = [1, 0.7, 0.5, 0.4, 0.35];
    // each lap starts where the one before ended, so the line has no gaps
    let carry: LatLon | undefined;
    for (const [lap, pts] of byLap(s.track)) {
      path(carry ? [carry, ...pts] : pts, AMBER, lap ? 1.3 : 2, laps[Math.min(lap, laps.length - 1)], lap ? [5, 4] : []);
      carry = pts.at(-1);
    }
  }

  for (const m of s.markers) {
    const [px, py] = [x(m.lon), y(m.lat)];
    g.fillStyle = m.color;
    g.strokeStyle = HALO;
    g.lineWidth = 1.5;
    if (m.kind === "craft") {
      g.fillRect(px - 3.5, py - 3.5, 7, 7);
      g.strokeRect(px - 3.5, py - 3.5, 7, 7);
    } else diamond(g, px, py, 5, m.kind === "site", m.color);
    labels.push({ text: m.label.toUpperCase(), color: m.color, x: px, y: py, gap: 5, alpha: 1, priority: m.kind === "craft" ? 3 : 2 });
  }
  if (s.landing) {
    const [px, py] = [x(s.landing.lon), y(s.landing.lat)];
    cross(g, px, py, 7);
    labels.push({ text: s.landing.label, color: RED, x: px, y: py, gap: 9, alpha: 1, priority: 5 });
  }
  if (s.craft) {
    const [px, py] = [x(s.craft.lon), y(s.craft.lat)];
    craftMark(g, px, py, 1);
    labels.push({ text: s.craft.label.toUpperCase(), color: GREEN, x: px, y: py, gap: 9, alpha: 1, priority: 6 });
  }

  g.font = '12px "Share Tech Mono", monospace';
  const title = s.body.toUpperCase();
  outlined(g, title, 26, 14, GREEN);
  const taken = [{ x: 26, y: 14, w: g.measureText(title).width }];
  const inset = img.closeUp && s.closeUp ? drawCloseUp(g, w, h, s, img.closeUp) : undefined;
  if (inset) taken.push(...inset);
  writeLabels(g, labels, taken, w, HALO);
}

/** Track points grouped by lap, in order. */
function byLap(track: GroundTrack): Map<number, LatLon[]> {
  const laps = new Map<number, LatLon[]>();
  for (const p of track.points) {
    const lap = laps.get(p.lap);
    if (lap) lap.push(p);
    else laps.set(p.lap, [p]);
  }
  return laps;
}

/** A site is a filled diamond, a waypoint an outline. */
function diamond(g: CanvasRenderingContext2D, px: number, py: number, r: number, filled: boolean, color: string) {
  g.beginPath();
  g.moveTo(px, py - r);
  g.lineTo(px + r, py);
  g.lineTo(px, py + r);
  g.lineTo(px - r, py);
  g.closePath();
  g.lineWidth = filled ? 1.5 : 3.5;
  g.strokeStyle = HALO;
  g.stroke();
  if (filled) g.fill();
  else {
    g.lineWidth = 1.5;
    g.strokeStyle = color;
    g.stroke();
  }
}
