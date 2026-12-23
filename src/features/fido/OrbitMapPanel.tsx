import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { copyKey, type ModuleProps } from "../../app/module";
import type { SettingsProps } from "../../app/panel";
import { useLinkState, useNamedTelemetry, useNumbers, useService, useServices, useSession } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { KRPC } from "../../core/links/ids";
import { readJson, writeJson } from "../../core/lib/storage";
import { fmtDist, fmtDuration } from "../../ui/format";
import type { Vec3 } from "../../ui/navballMath";
import { MapControls, craftColor } from "./MapControls";
import { type MapItem, OrbitMapCanvas, type OrbitScene } from "./OrbitMapCanvas";
import { planLegs, relativeInclination, relativeNodes } from "./maneuver";
import { maneuverDraft, withDraft } from "./maneuverDraft";
import { elementsAt, groundTrack, meanMotion, onGround, orbitOf, orbitPath, positionAt, radiusAt, spinOf } from "../../../shared/domain/orbit";
import { chosenCraft } from "../../core/links/craftChoice";
import { orbitMarks, surfacePoint, viewExtent } from "./orbit3d";
import { orbitTracker } from "./OrbitTracker";
import { LOOKAHEAD_LAPS, closestApproach } from "./rendezvous";
import { type MapPrefs, bodyPositions, parseMapPrefs, placeOrbit, spinAt } from "./systemMap";
import { useFlightPlan } from "./useFlightPlan";
import { useOrbit } from "../../app/useOrbit";

export interface OrbitMapConfig {
  /** Laps of ground track to predict; 0 hides it. */
  trackOrbits: number;
}
const TRACK_CHOICES = [0, 1, 2, 3, 5];
export const parseOrbitMap = (raw: Record<string, unknown>): OrbitMapConfig => ({
  trackOrbits: TRACK_CHOICES.includes(raw.trackOrbits as number) ? (raw.trackOrbits as number) : 2,
});

const KSC = { label: "KSC", lat: -0.0972, lon: -74.5577 };
const TARGET_COLOR = "#ff6fd8";
/** A closest approach nearer than this (m) is marked brightly; farther ones are drawn dim. */
const APPROACH_CLOSE = 50_000;

/** This map's centre and craft, kept in this browser under the panel's id. */
function useMapPrefs(id: string) {
  const { storage } = useServices();
  const key = `mc.map.${id}`;
  const [prefs, setPrefs] = useState<MapPrefs>(() => readJson(storage, key, parseMapPrefs));
  const change = (p: Partial<MapPrefs>) => {
    const next = { ...prefs, ...p };
    setPrefs(next);
    writeJson(storage, key, next);
  };
  return [prefs, change] as const;
}

/** The craft in use, other craft and the bodies, on their orbits round a globe, with the craft's ground track. */
export function OrbitMapPanel({ config, ctx }: ModuleProps<OrbitMapConfig>) {
  const { body, b, ...raw } = useOrbit();
  const { lat, lon, alt, speed, ut = 0 } = useNumbers({ lat: K.lat, lon: K.lon, alt: K.altitude, speed: K.orbitalVelocity, ut: K.ut });
  const { situation, name } = useNamedTelemetry({ situation: K.situation, name: K.name });
  const [prefs, setPrefs] = useMapPrefs(copyKey(ctx));
  const tracker = useService(orbitTracker);
  const { bodies, craft: allCraft, orbits } = useStore(tracker.store);
  const followed = useSession((s) => s.craft.resolvedId);
  const canList = useLinkState(KRPC) === "open";
  const plan = useFlightPlan();
  const draft = useStore(useService(maneuverDraft).store);

  const others = allCraft.filter((c) => c.id !== followed);
  const chosen = chosenCraft(prefs.craft, others);
  const ids = chosen.map((c) => c.id).join("|");
  useEffect(() => tracker.watch(ids ? ids.split("|") : []), [tracker, ids]);

  // --- the craft in use, round its own body
  // On the ground its "orbit" is only the ground's own motion: good for telling how far the body has turned, not to draw
  const grounded = typeof situation === "string" && onGround(situation);
  const solution = orbitOf(raw);
  const orbit = grounded || !prefs.mine ? undefined : solution;
  const home = bodies.find((x) => x.name === body);
  // With a body no link or table describes, its radius is what's left of the orbit's when the altitude is taken off
  const measured = solution && alt !== undefined ? Number((radiusAt(solution, solution.ta) - alt).toPrecision(3)) : 0;
  const homeRadius = home?.radius ?? b?.radius ?? (measured > 0 ? measured : 600000);
  const rotation = home?.rotation ?? b?.rotation;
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
  for (const c of chosen) {
    const p = orbits[c.id] && placeOrbit(orbits[c.id], ut, at, radiusOf);
    if (!p) continue;
    onMap++;
    items.push({ ...p, kind: "craft", label: c.name, color: craftColor(others, c), path: onGround(c.situation) ? [] : p.path });
  }

  // --- the target, and the nodes planned (with the one being drawn up)
  const target = plan.target;
  const tOrbit = orbit && target?.orbit;
  if (tOrbit && !items.some((i) => i.label === target.name)) {
    const p = placeOrbit(tOrbit, ut, at, radiusOf);
    if (p) items.push({ ...p, kind: "craft", label: target.name, color: TARGET_COLOR });
  }
  const planned = withDraft(plan.nodes, draft);
  const legs = orbit && plan.orbit && plan.now !== undefined ? planLegs(plan.orbit, planned.nodes, plan.now) : [];
  const isDraft = (l: { ut: number }) => planned.draft?.ut === l.ut;
  const approach = tOrbit && plan.inOrbit && target.inOrbit && plan.orbit && plan.now !== undefined ? closestApproach(plan.orbit, legs, tOrbit, plan.now) : undefined;
  const crossing = orbit && tOrbit ? relativeNodes(orbit, elementsAt(tOrbit, ut)) : undefined;

  const mine = orbit ? positionAt(orbit, orbit.ta) : prefs.mine && located ? surfacePoint(lat, lon, homeSpin, homeRadius) : undefined;
  const path = orbit && from && orbitPath(orbit, homeRadius).map(shift);
  const plans = from ? legs.map((l) => ({ path: orbitPath(elementsAt(l.after, l.ut), homeRadius).map(shift), draft: isDraft(l) })) : [];
  const reach = (p: Vec3) => Math.hypot(...p);
  const everything = Math.max(bodyRadius * 1.25, ...items.flatMap((i) => [i.pos, ...i.path]).map(reach), ...(path ?? []).map(reach), ...plans.flatMap((p) => p.path).map(reach));
  const marks = orbit && centred ? orbitMarks(orbit).filter((m) => !crossing || (m.label !== "AN" && m.label !== "DN")) : [];
  if (orbit && centred && crossing) marks.push({ label: "AN", pos: positionAt(orbit, crossing.an) }, { label: "DN", pos: positionAt(orbit, crossing.dn) });
  const scene: OrbitScene = {
    bodyName: centre,
    bodyRadius,
    atmosphere: mid?.atmosphere ?? (centred ? b?.atmo : undefined),
    spin,
    orbit: path,
    marks: marks.filter((m) => reach(m.pos) > bodyRadius),
    plans,
    nodes: from ? legs.map((l) => ({ pos: shift(l.pos), label: isDraft(l) ? "DRAFT" : "NODE", draft: isDraft(l) })) : [],
    approach:
      approach && from
        ? { craft: shift(approach.craft), target: shift(approach.target), label: `CA ${fmtDist(approach.distance).join(" ")}`, close: approach.distance < APPROACH_CLOSE }
        : undefined,
    craft: mine && from && { pos: shift(mine), label: typeof name === "string" ? name : "" },
    track:
      orbit && centred && located && motion && rotation && config.trackOrbits > 0
        ? groundTrack(orbit, { orbits: config.trackOrbits, craftLon: lon, bodyRadius, rotation, motion })
        : undefined,
    landmarks: centre === "Kerbin" ? [KSC] : [],
    items,
    extent: centred && prefs.mine && (orbit || located) ? Math.max(viewExtent(orbit, bodyRadius), ...plans.flatMap((p) => p.path).map(reach)) : everything,
    everything,
  };

  const status = !prefs.mine
    ? ""
    : grounded
      ? "ON THE SURFACE"
      : !orbit
        ? "NO ORBIT SOLUTION"
        : orbit.ecc >= 1
          ? "ESCAPE TRAJECTORY"
          : `INC ${orbit.inc.toFixed(1)}°`;
  const where = prefs.mine && located ? `${degrees(lat, "N", "S")} ${degrees(lon, "E", "W")}` : "";
  const notes = [
    status,
    where,
    prefs.mine && !from && body !== undefined ? `CRAFT IS AT ${body.toUpperCase()}` : "",
    chosen.length > onMap ? `${chosen.length - onMap} CRAFT NOT ON THIS MAP` : "",
    target && orbit && !target.sameBody ? `TARGET ${target.name.toUpperCase()} GOES ROUND ANOTHER BODY` : "",
    tOrbit ? `REL INC ${relativeInclination(orbit, tOrbit).toFixed(1)}°` : "",
    approach && plan.now !== undefined ? `CLOSEST ${fmtDist(approach.distance).join(" ")} IN ${fmtDuration(approach.ut - plan.now)}` : "",
    tOrbit && plan.inOrbit && target.inOrbit && !approach ? `NO PASS WITHIN ${LOOKAHEAD_LAPS} ORBITS` : "",
    tOrbit && !(plan.inOrbit && target.inOrbit) ? "CLOSEST APPROACH NEEDS BOTH IN ORBIT" : "",
    orbit && centred && !rotation && config.trackOrbits > 0 ? "NO GROUND TRACK: ROTATION UNKNOWN" : "",
  ].filter(Boolean);
  return (
    <div className="screen">
      <OrbitMapCanvas scene={scene} viewKey={`${centre}:${centred && grounded}`} label={`3D orbit map of ${centre || "the body"}. ${notes.join(". ")}`} />
      <div>{notes.join(" · ")}</div>
      <MapControls prefs={prefs} onChange={setPrefs} bodies={bodies} craft={others} name={typeof name === "string" ? name : ""} home={body ?? ""} canList={canList} />
    </div>
  );
}

const degrees = (v: number, plus: string, minus: string) => `${Math.abs(v).toFixed(1)}°${v < 0 ? minus : plus}`;

export function OrbitMapSettings({ config, setConfig }: SettingsProps<OrbitMapConfig>) {
  return (
    <label className="field">
      GROUND TRACK AHEAD
      <select value={config.trackOrbits} onChange={(e) => setConfig({ trackOrbits: Number(e.target.value) })}>
        {TRACK_CHOICES.map((n) => (
          <option key={n} value={n}>
            {n === 0 ? "OFF" : `${n} ORBIT${n > 1 ? "S" : ""}`}
          </option>
        ))}
      </select>
    </label>
  );
}
