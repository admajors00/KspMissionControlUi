/** What the ground track map draws, and the pens both the map and its close-up draw with. */
import type { GroundTrack } from "../../../shared/domain/orbit";
import type { LatLon } from "../../core/links/types";
import type { BiomeGrid } from "./biomes";
import type { CloseUp } from "./closeUp";
import type { HeightGrid } from "./terrain";

export const GREEN = "#33ff66";
export const AMBER = "#ffb000";
export const RED = "#ff4a3a";
/** Dark edging round text and lines, so they read on bright ground. */
export const HALO = "rgba(0,0,0,0.75)";

/** Something marked on the map. */
export interface GroundMarker extends LatLon {
  label: string;
  color: string;
  kind: "craft" | "site" | "waypoint";
}

/** What the map shows. */
export interface GroundScene {
  body: string;
  /** Metres; for the close-up's scale. */
  radius?: number;
  terrain?: HeightGrid;
  biomes?: BiomeGrid;
  showBiomes: boolean;
  /** The ground round the landing point (or the craft on the surface), read closely. */
  closeUp?: CloseUp;
  closeUpTitle?: string;
  /** Where the followed craft has been, oldest first. */
  trail: LatLon[];
  /** Where it is going. */
  track?: GroundTrack;
  craft?: LatLon & { label: string };
  landing?: LatLon & { label: string };
  markers: GroundMarker[];
}

export function stroke(g: CanvasRenderingContext2D, color: string, pts: readonly (readonly [number, number])[]) {
  if (pts.length < 2) return;
  g.strokeStyle = color;
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (const [px, py] of pts.slice(1)) g.lineTo(px, py);
  g.stroke();
}

/** Text with a dark edge, readable on light ground or dark. */
export function outlined(g: CanvasRenderingContext2D, text: string, x: number, y: number, color: string) {
  g.lineWidth = 3;
  g.strokeStyle = HALO;
  g.strokeText(text, x, y);
  g.fillStyle = color;
  g.fillText(text, x, y);
}

/** The landing point: a red ring and cross. */
export function cross(g: CanvasRenderingContext2D, px: number, py: number, r: number) {
  for (const [color, width] of [[HALO, 4], [RED, 2]] as const) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.arc(px, py, r, 0, Math.PI * 2);
    g.moveTo(px - r * 1.6, py - r * 1.6);
    g.lineTo(px + r * 1.6, py + r * 1.6);
    g.moveTo(px + r * 1.6, py - r * 1.6);
    g.lineTo(px - r * 1.6, py + r * 1.6);
    g.stroke();
  }
}

/** The followed craft: a green dot in a ring. */
export function craftMark(g: CanvasRenderingContext2D, px: number, py: number, scale: number) {
  g.fillStyle = GREEN;
  g.strokeStyle = HALO;
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(px, py, 4.5 * scale, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.strokeStyle = GREEN;
  g.beginPath();
  g.arc(px, py, 9 * scale, 0, Math.PI * 2);
  g.stroke();
}
