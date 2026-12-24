/** Builds what the 3D orbit map draws, and the notes under it, from telemetry, the trackers and the map's choices. Pure. */
import type { OrbitState } from "../../../shared/domain/kepler";
import { type Elements, elementsAt, groundTrack, meanMotion, measuredRadius, onGround, orbitOf, orbitPath, orbitStatus, positionAt, radiusAt, spinOf } from "../../../shared/domain/orbit";
import { KSC } from "../../../shared/domain/sites";
import type { BodyInfo, CraftInfo } from "../../core/links/types";
import { markerColor } from "../../ui/CheckList";
import { fmtDist, fmtDuration } from "../../ui/format";
import type { Vec3 } from "../../ui/navballMath";
import { type NodeLeg, type PlannedNode, planLegs, relativeInclination, relativeNodes } from "./maneuver";
import type { MapItem, OrbitScene } from "./OrbitMapCanvas";
import { orbitMarks, surfacePoint, viewExtent } from "./orbit3d";
import { type Approach, LOOKAHEAD_LAPS } from "./rendezvous";
import { type MapPrefs, bodyPositions, placeOrbit, spinAt } from "./systemMap";
import { placeFlight } from "./flightScene";
import { trajectory } from "./trajectory";
import { meanAnomaly } from "../../../shared/domain/kepler";
import type { FlightPlan } from "./useFlightPlan";

const TARGET_COLOR = "#ff6fd8";
/** A closest approach nearer than this (m) is marked brightly; farther ones are drawn dim. */
const APPROACH_CLOSE = 50_000;

export const craftColor = (list: readonly CraftInfo[], c: CraftInfo) => markerColor(list.indexOf(c));

export interface OrbitSceneInput {
  /** The body the followed craft goes round, and what the stock table says of it. */
  body?: string;
  table?: { radius?: number; rotation?: number; atmo?: number };
  /** The followed craft's orbit, from telemetry. */
  elements: { [K in keyof Elements]?: number };
  lat?: number;
  lon?: number;
  /** Metres above sea level. */
  alt?: number;
  speed?: number;
  ut: number;
  situation?: string;
  name: string;
  prefs: MapPrefs;
  bodies: readonly BodyInfo[];
  /** Other craft (for their colours) and those of them chosen for the map, with the orbits the tracker has read. */
  others: readonly CraftInfo[];
  chosen: readonly CraftInfo[];
  orbits: Readonly<Record<string, OrbitState>>;
  plan: Pick<FlightPlan, "orbit" | "now" | "inOrbit" | "target">;
  /** The maneuver nodes, the one being drawn up included, and that one. */
  nodes: readonly PlannedNode[];
  draft?: PlannedNode;
  /** Laps of ground track to predict; 0 hides it. */
  trackOrbits: number;
  /** The closest approach along the planned nodes (shared, as other readers want it too). */
  approach: (o: OrbitState, legs: readonly NodeLeg[], target: OrbitState, now: number) => Approach | undefined;
}

export interface OrbitSceneResult {
  scene: OrbitScene;
  notes: string[];
  /** The body at the middle of the map. */
  centre: string;
  /** The followed craft is on the ground (its "orbit" is only the ground's own motion). */
  grounded: boolean;
}

export function orbitScene(i: OrbitSceneInput): OrbitSceneResult {
  const { body, table, lat, lon, alt, speed, ut, prefs, bodies, plan } = i;
  // --- the craft in use, round its own body
  const grounded = !!i.situation && onGround(i.situation);
  const solution = orbitOf(i.elements);
  const orbit = grounded || !prefs.mine ? undefined : solution;
  const home = bodies.find((x) => x.name === body);
  // With a body no link or table describes, its radius is what's left of the orbit's when the altitude is taken off
  const measured = solution && alt !== undefined ? measuredRadius(radiusAt(solution, solution.ta), alt) : undefined;
  const homeRadius = home?.radius ?? table?.radius ?? measured ?? 600000;
  const rotation = home?.rotation ?? table?.rotation;
  const located = lat !== undefined && lon !== undefined;
  const homeSpin = solution && located ? spinOf(solution, lon) : (spinAt(home, ut) ?? 0);
  const motion = orbit && speed !== undefined ? meanMotion(orbit, speed) : undefined;

  // --- the map round its centre
  const centre = prefs.centre || body || "";
  const centred = centre === (body ?? "");
  const mid = bodies.find((x) => x.name === centre);
  const bodyRadius = centred ? homeRadius : (mid?.radius ?? 600000);
  const spin = centred ? homeSpin : (spinAt(mid, ut) ?? 0);
  const at = bodyPositions(bodies, centre, ut);
  const radiusOf = (n: string) => bodies.find((x) => x.name === n)?.radius ?? homeRadius;
  const from = body === undefined ? undefined : at.get(body); // where the craft's body is, if it's on this map
  const shift = (p: Vec3): Vec3 => [p[0] + from![0], p[1] + from![1], p[2] + from![2]];

  const items: MapItem[] = [];
  if (prefs.bodies)
    for (const x of bodies) {
      const p = x.orbit && x.name !== centre && placeOrbit(x.orbit, ut, at, radiusOf);
      if (p) items.push({ ...p, kind: "body", label: x.name, color: "#8fb0c4", radius: x.radius });
    }
  let onMap = 0;
  for (const c of i.chosen) {
    const p = i.orbits[c.id] && placeOrbit(i.orbits[c.id], ut, at, radiusOf);
    if (!p) continue;
    onMap++;
    items.push({ ...p, kind: "craft", label: c.name, color: craftColor(i.others, c), path: onGround(c.situation) ? [] : p.path });
  }

  // --- the target, and the nodes planned (with the one being drawn up)
  const target = plan.target;
  const tOrbit = orbit && target?.orbit;
  if (tOrbit && !items.some((x) => x.label === target.name)) {
    const p = placeOrbit(tOrbit, ut, at, radiusOf);
    if (p) items.push({ ...p, kind: "craft", label: target.name, color: TARGET_COLOR });
  }
  const legs = orbit && plan.orbit && plan.now !== undefined ? planLegs(plan.orbit, i.nodes, plan.now) : [];
  const approach = tOrbit && plan.inOrbit && target.inOrbit && plan.orbit && plan.now !== undefined ? i.approach(plan.orbit, legs, tOrbit, plan.now) : undefined;
  const crossing = orbit && tOrbit ? relativeNodes(orbit, elementsAt(tOrbit, ut)) : undefined;

  const mine = orbit ? positionAt(orbit, orbit.ta) : prefs.mine && located ? surfacePoint(lat, lon, homeSpin, homeRadius) : undefined;
  // The path ahead, cut where it changes sphere of influence, through each node
  const flight =
    orbit && plan.orbit && plan.now !== undefined && body !== undefined
      ? placeFlight(trajectory(plan.orbit, plan.now, i.nodes, bodies), { bodies, centre, body, from, now: plan.now, radiusOf, draftUt: i.draft?.ut })
      : undefined;
  const path = flight?.orbit ?? (orbit && from && orbitPath(orbit, homeRadius).map(shift));
  const plans = flight?.plans ?? [];
  const reach = (p: Vec3) => Math.hypot(...p);
  const everything = Math.max(
    bodyRadius * 1.25,
    ...items.flatMap((x) => [x.pos, ...x.path]).map(reach),
    ...(path ?? []).map(reach),
    ...plans.flatMap((p) => p.path).map(reach),
    ...(flight?.coast ?? []).flat().map(reach),
    ...(flight?.ghosts ?? []).map((g) => reach(g.pos) + g.radius),
  );
  // What the view is sized to. Planned orbits and the craft chosen from the list are left out, so drawing up a burn or
  // ticking a craft never zooms the map: FIT ALL takes them in.
  const bodiesShown = items.filter((x) => x.kind === "body").flatMap((x) => [x.pos, ...x.path]);
  const extent =
    centred && prefs.mine && (orbit || located)
      ? viewExtent(orbit, bodyRadius)
      : Math.max(bodyRadius * 1.25, ...bodiesShown.map(reach), ...(path ?? []).map(reach), ...(mine && from ? [reach(shift(mine))] : []));
  const marks = orbit && centred ? orbitMarks(orbit).filter((m) => !crossing || (m.label !== "AN" && m.label !== "DN")) : [];
  if (orbit && centred && crossing) marks.push({ label: "AN", pos: positionAt(orbit, crossing.an), ta: crossing.an }, { label: "DN", pos: positionAt(orbit, crossing.dn), ta: crossing.dn });
  /** The craft gets there before it leaves the orbit. */
  const flown = (ta: number) => {
    if (!flight || flight.leaves === Infinity || !plan.orbit || plan.now === undefined) return true;
    const o = plan.orbit;
    let ahead = meanAnomaly(o.ecc, ta) - (o.m0 + (plan.now - o.ut) * o.motion);
    if (o.ecc < 1) ahead = ((ahead % 360) + 360) % 360;
    return ahead >= 0 && ahead / o.motion <= flight.leaves;
  };
  const scene: OrbitScene = {
    bodyName: centre,
    bodyRadius,
    atmosphere: mid?.atmosphere ?? (centred ? table?.atmo : undefined),
    spin,
    orbit: path,
    marks: marks.filter((m) => reach(m.pos) > bodyRadius && flown(m.ta)),
    plans,
    coast: flight?.coast ?? [],
    nodes: flight?.nodes ?? [],
    ghosts: flight?.ghosts ?? [],
    changes: flight?.changes ?? [],
    approach:
      approach && from
        ? { craft: shift(approach.craft), target: shift(approach.target), label: `CA ${fmtDist(approach.distance).join(" ")}`, close: approach.distance < APPROACH_CLOSE }
        : undefined,
    craft: mine && from && { pos: shift(mine), label: i.name },
    track:
      orbit && centred && located && motion && rotation && i.trackOrbits > 0
        ? groundTrack(orbit, { orbits: i.trackOrbits, craftLon: lon, bodyRadius, rotation, motion })
        : undefined,
    landmarks: centre === KSC.body ? [{ label: KSC.name, lat: KSC.lat, lon: KSC.lon }] : [],
    items,
    extent,
    everything,
  };

  const status = prefs.mine ? orbitStatus(grounded, orbit) : "";
  const notes = [
    status,
    prefs.mine && located ? `${degrees(lat, "N", "S")} ${degrees(lon, "E", "W")}` : "",
    prefs.mine && !from && body !== undefined ? `CRAFT IS AT ${body.toUpperCase()}` : "",
    i.chosen.length > onMap ? `${i.chosen.length - onMap} CRAFT NOT ON THIS MAP` : "",
    target && orbit && !target.sameBody ? `TARGET ${target.name.toUpperCase()} GOES ROUND ANOTHER BODY` : "",
    ...(flight?.notes ?? []),
    tOrbit ? `REL INC ${relativeInclination(orbit, tOrbit).toFixed(1)}°` : "",
    approach && plan.now !== undefined ? `CLOSEST ${fmtDist(approach.distance).join(" ")} IN ${fmtDuration(approach.ut - plan.now)}` : "",
    tOrbit && plan.inOrbit && target.inOrbit && !approach ? `NO PASS WITHIN ${LOOKAHEAD_LAPS} ORBITS` : "",
    tOrbit && !(plan.inOrbit && target.inOrbit) ? "CLOSEST APPROACH NEEDS BOTH IN ORBIT" : "",
    orbit && centred && !rotation && i.trackOrbits > 0 ? "NO GROUND TRACK: ROTATION UNKNOWN" : "",
  ].filter(Boolean);
  return { scene, notes, centre, grounded };
}

const degrees = (v: number, plus: string, minus: string) => `${Math.abs(v).toFixed(1)}°${v < 0 ? minus : plus}`;
