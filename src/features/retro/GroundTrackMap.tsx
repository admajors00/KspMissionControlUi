import { useEffect } from "react";
import { useStore } from "zustand";
import { copyKey, type ModuleProps } from "../../app/module";
import type { SettingsProps } from "../../app/panel";
import { useLinkState, useNamedTelemetry, useNumbers, useService, useSession } from "../../app/hooks";
import { useOrbit } from "../../app/useOrbit";
import { K } from "../../core/api/keys";
import { chosenCraft } from "../../core/links/craftChoice";
import { KRPC } from "../../core/links/ids";
import type { CraftInfo } from "../../core/links/types";
import { markerColor } from "../../ui/CheckList";
import type { GroundMarker } from "./mapDrawing";
import { flightTrail } from "./FlightTrail";
import { type Place, placesOn, surfaceCraft } from "./groundMap";
import { GroundMapControls } from "./GroundMapControls";
import { groundScene, trailKey } from "./groundScene";
import { GroundTrackCanvas } from "./GroundTrackCanvas";
import { surfaceTracker } from "./SurfaceTracker";
import { terrainKey, terrainMaps } from "./TerrainMaps";
import { useGroundMapPrefs } from "./useGroundMapPrefs";

export interface GroundTrackConfig {
  /** Laps of ground track to predict; 0 hides it. */
  trackOrbits: number;
}
const TRACK_CHOICES = [0, 1, 2, 3, 5];
export const parseGroundTrack = (raw: Record<string, unknown>): GroundTrackConfig => ({
  trackOrbits: TRACK_CHOICES.includes(raw.trackOrbits as number) ? (raw.trackOrbits as number) : 2,
});

const SITE_COLOR = "#9fd4ff";
const WAYPOINT_COLOR = "#c9a0ff";
const placeColor = (p: Place) => (p.kind === "site" ? SITE_COLOR : WAYPOINT_COLOR);

/** A flat map of the craft's body: terrain, the path flown and ahead, the landing point, other craft and places. */
export function GroundTrackMap({ config, ctx }: ModuleProps<GroundTrackConfig>) {
  const { body, b, ...elements } = useOrbit();
  const n = useNumbers({ lat: K.lat, lon: K.lon, alt: K.altitude, speed: K.orbitalVelocity, ut: K.ut, pLat: K.predictedLat, pLon: K.predictedLon, tti: K.timeToImpact });
  const { situation, name } = useNamedTelemetry({ situation: K.situation, name: K.name });
  const craftName = typeof name === "string" ? name : "";
  const here = body ?? "";
  const [prefs, setPrefs] = useGroundMapPrefs(copyKey(ctx));
  const canList = useLinkState(KRPC) === "open";
  const followed = useSession((s) => s.craft.resolvedId);

  const tracker = useService(surfaceTracker);
  const { craft, positions, waypoints, sites, bodies } = useStore(tracker.store);
  // The map is read for the body kRPC describes: its own radius tells a planet pack's body from a stock one
  const known = bodies.find((x) => x.name === here);
  const radius = known?.radius;
  const key = radius ? terrainKey(here, radius) : "";
  const terrain = useService(terrainMaps);
  const grid = useStore(terrain.store, (s) => s.heights[key]);
  const biomes = useStore(terrain.store, (s) => s.biomes[key]);
  const closeUp = useStore(terrain.store, (s) => (s.closeUp?.key === key ? s.closeUp : undefined));
  const trails = useService(flightTrail);
  const trail = useStore(trails.store);

  const others = surfaceCraft(craft, here, followed);
  const chosen = chosenCraft(prefs.craft, others);
  const ids = chosen.map((c) => c.id).join("|");
  useEffect(() => tracker.watch(ids ? ids.split("|") : []), [tracker, ids]);
  useEffect(() => {
    if (radius) terrain.want(here, radius);
  }, [terrain, here, radius, canList]);
  const { lat, lon, ut } = n;
  useEffect(() => {
    if (here && craftName && lat !== undefined && lon !== undefined && ut !== undefined) trails.add(trailKey(craftName, here), { lat, lon, ut });
  }, [trails, here, craftName, lat, lon, ut]);

  const colorOf = (c: CraftInfo) => markerColor(others.indexOf(c));
  const places = placesOn(here, radius ?? b?.radius, waypoints, sites);
  const markers: GroundMarker[] = [
    ...places.filter((p) => prefs.places.includes(p.id)).map((p): GroundMarker => ({ lat: p.lat, lon: p.lon, label: p.name, color: placeColor(p), kind: p.kind })),
    ...chosen.flatMap((c): GroundMarker[] => {
      const at = positions[c.id];
      return at && at.body === here ? [{ lat: at.lat, lon: at.lon, label: c.name, color: colorOf(c), kind: "craft" }] : [];
    }),
  ];
  const { scene, notes, closeUpAt } = groundScene({
    body: here,
    name: craftName,
    situation: typeof situation === "string" ? situation : undefined,
    elements,
    lat,
    lon,
    altitude: n.alt,
    speed: n.speed,
    bodyRadius: known?.radius ?? b?.radius,
    rotation: known?.rotation ?? b?.rotation,
    trackOrbits: config.trackOrbits,
    grid,
    biomes,
    showBiomes: prefs.biomes,
    closeUp,
    predicted: { lat: n.pLat, lon: n.pLon, timeToImpact: n.tti },
    trail: prefs.trail ? trail : undefined,
    markers,
  });
  if (!grid && !canList) notes.push("NO TERRAIN: NEEDS KRPC");
  if (grid && prefs.biomes && biomes && biomes.loaded < biomes.rows) notes.push(`BIOMES ${Math.round((100 * biomes.loaded) / biomes.rows)}%`);
  // the close-up follows the landing point (or the craft on the ground), read again once it has moved well off
  const closeLat = closeUpAt && Math.round(closeUpAt.lat * 4) / 4, closeLon = closeUpAt && Math.round(closeUpAt.lon * 4) / 4;
  useEffect(() => {
    if (radius && closeLat !== undefined && closeLon !== undefined) terrain.closeUpAt(here, radius, { lat: closeLat, lon: closeLon });
  }, [terrain, here, radius, closeLat, closeLon]);

  return (
    <div className="screen">
      <GroundTrackCanvas
        scene={scene}
        label={`Ground track map of ${here || "the body"}. ${notes.join(". ")}`}
        closeUpOpen={prefs.closeUp}
        onCloseUpOpen={(closeUp) => setPrefs({ closeUp })}
      />
      <div>{notes.join(" · ")}</div>
      <GroundMapControls
        prefs={prefs}
        onChange={setPrefs}
        craft={others}
        places={places}
        colorOf={colorOf}
        placeColor={placeColor}
        canList={canList}
        onClearTrail={() => trails.clear()}
      />
    </div>
  );
}

export function GroundTrackSettings({ config, setConfig }: SettingsProps<GroundTrackConfig>) {
  return (
    <label className="field">
      GROUND TRACK AHEAD
      <select value={config.trackOrbits} onChange={(e) => setConfig({ trackOrbits: Number(e.target.value) })}>
        {TRACK_CHOICES.map((c) => (
          <option key={c} value={c}>
            {c === 0 ? "OFF" : `${c} ORBIT${c > 1 ? "S" : ""}`}
          </option>
        ))}
      </select>
    </label>
  );
}
