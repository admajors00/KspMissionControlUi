/** What the ground track map shows and the operator's choices for it. Pure: the component only draws the result. */
import { type GroundTrack, onGround } from "../../../shared/domain/orbit";
import { type SavedCraft, parseSavedCraft } from "../../core/links/craftChoice";
import type { CraftInfo, LatLon, SurfaceWaypoint } from "../../core/links/types";
import { LAUNCH_SITES } from "../../../shared/domain/sites";

// ---------- the operator's choices ----------

export interface GroundMapPrefs {
  /** Other craft to mark. */
  craft: SavedCraft[];
  /** Ids of the sites and waypoints to mark (see `placesOn`). */
  places: string[];
  /** Draw the path flown so far. */
  trail: boolean;
  /** Colour the map by biome. */
  biomes: boolean;
  /** Show the close-up inset (minimised when false). */
  closeUp: boolean;
}

const KSC_ID = "site:KSC";

export function parseGroundMapPrefs(raw: unknown): GroundMapPrefs {
  const v = (raw ?? {}) as Partial<GroundMapPrefs>;
  return {
    craft: parseSavedCraft(v.craft),
    places: Array.isArray(v.places) ? v.places.filter((p): p is string => typeof p === "string") : [KSC_ID],
    trail: v.trail !== false,
    biomes: v.biomes === true,
    closeUp: v.closeUp !== false,
  };
}

/** Add an id to the list, or take it out. */
export const toggleId = (list: readonly string[], id: string): string[] => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/**
 * Mark everything offered here, or nothing. Choices for other bodies (craft and places not offered now) are kept, so
 * they come back on the map when the craft goes there.
 */
export function chooseAll(prefs: GroundMapPrefs, craft: readonly CraftInfo[], places: readonly Place[], on: boolean): Pick<GroundMapPrefs, "craft" | "places"> {
  const otherCraft = prefs.craft.filter((s) => !craft.some((c) => c.name === s.name));
  const otherPlaces = prefs.places.filter((id) => !places.some((p) => p.id === id));
  return on
    ? { craft: [...craft.map(({ id, name }) => ({ id, name })), ...otherCraft], places: [...places.map((p) => p.id), ...otherPlaces] }
    : { craft: otherCraft, places: otherPlaces };
}

// ---------- what can be marked ----------

/** A fixed place on the surface. */
export interface Place extends LatLon {
  /** Stable across sessions: "site:<name>" or "wp:<name>". */
  id: string;
  name: string;
  kind: "site" | "waypoint";
}

/** Stock Kerbin's radius (m): a planet pack's body of the same name but another size has other launch sites. */
const STOCK_RADIUS: Record<string, number> = { Kerbin: 600000 };

/**
 * The launch sites and waypoints on a body of this radius. The sites are the game's own when it has listed them;
 * otherwise the stock ones every game has, and only on the stock body they belong to (a planet pack's Kerbin of
 * another size has other sites).
 */
export function placesOn(body: string, radius: number | undefined, waypoints: readonly SurfaceWaypoint[], gameSites: readonly SurfaceWaypoint[] | null = null): Place[] {
  const stock = radius !== undefined && Math.abs(radius - (STOCK_RADIUS[body] ?? NaN)) < 1000;
  const sites = (gameSites ?? LAUNCH_SITES.filter(() => stock))
    .filter((s) => s.body === body).map((s): Place => ({ id: `site:${s.name}`, name: s.name, kind: "site", lat: s.lat, lon: s.lon }));
  const marked = waypoints.filter((w) => w.body === body).map((w): Place => ({ id: `wp:${w.name}`, name: w.name, kind: "waypoint", lat: w.lat, lon: w.lon }));
  return [...sites, ...marked];
}

/** Craft sitting on this body's surface, other than the one followed. */
export function surfaceCraft(list: readonly CraftInfo[], body: string, followed: string | null): CraftInfo[] {
  return list.filter((c) => c.id !== followed && c.body === body && onGround(c.situation));
}

// ---------- the path flown ----------

export interface TrailPoint extends LatLon {
  /** Universal time, seconds. */
  ut: number;
}
export interface Trail {
  /** Which craft over which body: a new key starts the trail again. */
  key: string;
  points: TrailPoint[];
}
export const NO_TRAIL: Trail = { key: "", points: [] };
/** Points kept: some hours of flight at the spacing below. */
const TRAIL_MAX = 1500;
/** Degrees the craft must move before a new point is kept (unless a minute has passed). */
const TRAIL_STEP = 0.25;

/**
 * The trail with the craft's latest position. Another craft or body, or time going back (a revert or a quickload),
 * starts it again. Returns the same trail when the craft has hardly moved, so nothing redraws.
 */
export function extendTrail(trail: Trail, key: string, p: TrailPoint): Trail {
  const last = trail.points.at(-1);
  if (trail.key !== key || !last || p.ut < last.ut - 1) return { key, points: [p] };
  const moved = Math.hypot(p.lat - last.lat, Math.abs(p.lon - last.lon) > 180 ? 360 - Math.abs(p.lon - last.lon) : p.lon - last.lon);
  if (moved < TRAIL_STEP && p.ut - last.ut < 60) return trail;
  return { key, points: [...trail.points.slice(-(TRAIL_MAX - 1)), p] };
}

// ---------- drawing on a flat map ----------

/** A line broken where it crosses the 180° meridian, so it doesn't streak across the map. */
export function splitAtSeam<T extends LatLon>(points: readonly T[]): T[][] {
  const out: T[][] = [];
  let run: T[] = [];
  for (const p of points) {
    const prev = run.at(-1);
    if (prev && Math.abs(p.lon - prev.lon) > 180) {
      out.push(run);
      run = [];
    }
    run.push(p);
  }
  if (run.length) out.push(run);
  return out;
}

// ---------- where it comes down ----------

export interface Landing extends LatLon {
  /** Seconds from now, when known. */
  t?: number;
  /** Telemachus' own prediction, or where the coasting orbit meets the ground. */
  source: "telemachus" | "coast";
}

const finite = (v: number | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** Where the craft will come down: Telemachus' prediction while it has one, else the end of a track that hits. */
export function landingPoint(predicted: { lat?: number; lon?: number; timeToImpact?: number }, track: GroundTrack | undefined): Landing | undefined {
  const { lat, lon, timeToImpact } = predicted;
  if (finite(lat) && finite(lon) && finite(timeToImpact) && timeToImpact > 0 && Math.abs(lat) <= 90) return { lat, lon, t: timeToImpact, source: "telemachus" };
  const end = track?.impact ? track.points.at(-1) : undefined;
  return end && { lat: end.lat, lon: end.lon, t: end.t, source: "coast" };
}
