/** The close-up inset in the ground track map's corner: the ground round the landing point (or the craft). */
import { wrap180 } from "../../../shared/domain/orbit";
import type { TakenSpot } from "../../ui/canvasLabels";
import { closeUpArea } from "./closeUp";
import { AMBER, type GroundScene, HALO, craftMark, cross, outlined, stroke } from "./mapDrawing";
import { splitAtSeam } from "./groundMap";

const RAD = Math.PI / 180;

/** Where the inset's picture sits on a map w × h (its title bar is the 18 px above it). */
export function insetBox(w: number, h: number): { left: number; top: number; size: number } {
  const size = Math.round(Math.min(220, h * 0.46));
  return { left: w - size - 8, top: h - size - 8, size };
}

/** Draws the inset; returns where it is, so the map's labels keep clear of it. */
export function drawCloseUp(g: CanvasRenderingContext2D, w: number, h: number, s: GroundScene, image: HTMLCanvasElement): TakenSpot[] {
  const c = s.closeUp!;
  const { left, top, size } = insetBox(w, h);
  const area = closeUpArea(c);
  // inside the square: longitude measured from its centre, so a square across ±180 works too
  const x = (lon: number) => left + ((wrap180(lon - c.centre.lon) + c.span / 2) / c.span) * size;
  const y = (lat: number) => top + ((area.north - lat) / c.span) * size;
  const inside = (p: { lat: number; lon: number }) => Math.abs(p.lat - c.centre.lat) <= c.span / 2 && Math.abs(wrap180(p.lon - c.centre.lon)) <= c.span / 2;

  g.fillStyle = "#000";
  g.fillRect(left - 2, top - 18, size + 4, size + 20);
  g.globalAlpha = c.loaded / c.samples < 1 ? 0.6 : 1;
  g.drawImage(image, left, top, size, size);
  g.globalAlpha = 1;
  g.save();
  g.beginPath();
  g.rect(left, top, size, size);
  g.clip();

  if (s.track) {
    const pts = s.track.points.filter(inside);
    g.lineWidth = 2;
    for (const run of splitAtSeam(pts)) stroke(g, AMBER, run.map((p): [number, number] => [x(p.lon), y(p.lat)]));
  }
  if (s.landing && inside(s.landing)) cross(g, x(s.landing.lon), y(s.landing.lat), 9);
  if (s.craft && inside(s.craft)) craftMark(g, x(s.craft.lon), y(s.craft.lat), 1.2);
  g.restore();

  g.strokeStyle = "rgba(220,255,230,0.5)";
  g.lineWidth = 1;
  g.strokeRect(left - 0.5, top - 0.5, size + 1, size + 1);
  g.font = '11px "Share Tech Mono", monospace';
  outlined(g, (s.closeUpTitle ?? "CLOSE-UP").toUpperCase(), left + 2, top - 5, "rgba(220,255,230,0.9)");
  if (s.radius) {
    // a scale bar a quarter of the square across
    const km = (s.radius * c.span * RAD * Math.cos(c.centre.lat * RAD)) / 4 / 1000;
    const bar = size / 4;
    g.strokeStyle = HALO;
    g.lineWidth = 4;
    stroke(g, HALO, [[left + 8, top + size - 10], [left + 8 + bar, top + size - 10]]);
    g.lineWidth = 2;
    stroke(g, "#fff", [[left + 8, top + size - 10], [left + 8 + bar, top + size - 10]]);
    outlined(g, `${km < 10 ? km.toFixed(1) : Math.round(km)} KM`, left + 12 + bar, top + size - 6, "#fff");
  }
  // the whole inset, as lines of text the labels must not land on
  return Array.from({ length: Math.ceil((size + 30) / 10) }, (_, i) => ({ x: left - 2, y: top - 12 + i * 10, w: size + 4 }));
}
