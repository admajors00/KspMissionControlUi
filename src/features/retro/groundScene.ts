/** Builds what the ground track map draws, and the notes under it, from telemetry and the map's choices. Pure. */
import { type Elements, groundTrack, meanMotion, onGround, orbitOf, radiusAt } from "../../../shared/domain/orbit";
import type { LatLon } from "../../core/links/types";
import { fmtDuration } from "../../ui/format";
import type { GroundMarker, GroundScene } from "./drawGroundMap";
import { type Trail, landingPoint } from "./groundMap";
import { type HeightGrid, isComplete, surfaceHeight } from "./terrain";

export interface GroundInput {
  body: string;
  name: string;
  situation?: string;
  /** The followed craft's orbit, from telemetry. */
  elements: { [K in keyof Elements]?: number };
  lat?: number;
  lon?: number;
  /** Metres above sea level. */
  altitude?: number;
  /** Orbital speed (m/s), for the mean motion. */
  speed?: number;
  /** What a link or the stock table says of the body; undefined when nothing does. */
  bodyRadius?: number;
  /** Sidereal rotation period (s). */
  rotation?: number;
  /** Laps of track to predict; 0 hides it. */
  trackOrbits: number;
  grid?: HeightGrid;
  /** Telemachus' landing prediction. */
  predicted: { lat?: number; lon?: number; timeToImpact?: number };
  trail?: Trail;
  markers: GroundMarker[];
}

const deg = (v: number, plus: string, minus: string) => `${Math.abs(v).toFixed(1)}°${v < 0 ? minus : plus}`;
const where = (p: LatLon) => `${deg(p.lat, "N", "S")} ${deg(p.lon, "E", "W")}`;

export function groundScene(i: GroundInput): { scene: GroundScene; notes: string[] } {
  const grounded = typeof i.situation === "string" && onGround(i.situation);
  const solution = orbitOf(i.elements);
  const orbit = grounded ? undefined : solution;
  const located = i.lat !== undefined && i.lon !== undefined && Number.isFinite(i.lat + i.lon);
  // A body nothing describes: its radius is what's left of the orbit's when the altitude is taken off
  const measured = solution && i.altitude !== undefined ? Number((radiusAt(solution, solution.ta) - i.altitude).toPrecision(3)) : 0;
  const radius = i.bodyRadius ?? (measured > 0 ? measured : undefined);
  const motion = orbit && i.speed !== undefined ? meanMotion(orbit, i.speed) : undefined;
  const terrain = i.grid && isComplete(i.grid) ? i.grid : undefined;

  const track =
    orbit && located && motion && i.rotation && radius && i.trackOrbits > 0
      ? groundTrack(orbit, {
          orbits: i.trackOrbits,
          craftLon: i.lon!,
          bodyRadius: radius,
          rotation: i.rotation,
          motion,
          heightAt: terrain && ((lat, lon) => surfaceHeight(terrain, lat, lon)),
        })
      : undefined;
  const landing = grounded ? undefined : landingPoint(i.predicted, track);
  const sameTrail = i.trail && i.trail.key === trailKey(i.name, i.body);

  const scene: GroundScene = {
    body: i.body,
    terrain: i.grid,
    trail: sameTrail ? i.trail!.points : [],
    track,
    craft: located ? { lat: i.lat!, lon: i.lon!, label: i.name } : undefined,
    landing: landing && { lat: landing.lat, lon: landing.lon, label: landing.t !== undefined ? `LANDING T-${fmtDuration(landing.t)}` : "LANDING" },
    markers: i.markers,
  };

  const status = grounded ? "ON THE SURFACE" : !orbit ? "NO ORBIT SOLUTION" : orbit.ecc >= 1 ? "ESCAPE TRAJECTORY" : `INC ${orbit.inc.toFixed(1)}°`;
  const loading = i.grid && !isComplete(i.grid) ? `TERRAIN ${Math.round((100 * i.grid.loaded) / i.grid.rows)}%` : "";
  const notes = [
    status,
    located ? where(scene.craft!) : "",
    landing ? `LANDING ${where(landing)}${landing.t !== undefined ? ` IN ${fmtDuration(landing.t)}` : ""} (${landing.source === "telemachus" ? "TELEMACHUS" : "COASTING, NO DRAG"})` : "",
    orbit && !i.rotation && i.trackOrbits > 0 ? "NO GROUND TRACK: ROTATION UNKNOWN" : "",
    loading,
  ].filter(Boolean);
  return { scene, notes };
}

/** The trail belongs to one craft over one body. */
export const trailKey = (name: string, body: string) => `${name}|${body}`;
