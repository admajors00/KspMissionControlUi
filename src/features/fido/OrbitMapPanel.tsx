import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { copyKey, type ModuleProps } from "../../app/module";
import type { SettingsProps } from "../../app/panel";
import { useLinkState, useNamedTelemetry, useNumbers, useService, useServices, useSession } from "../../app/hooks";
import { useOrbit } from "../../app/useOrbit";
import { K } from "../../core/api/keys";
import { chosenCraft } from "../../core/links/craftChoice";
import { KRPC } from "../../core/links/ids";
import { readJson, writeJson } from "../../core/lib/storage";
import { MapControls } from "./MapControls";
import { OrbitMapCanvas } from "./OrbitMapCanvas";
import { maneuverDraft, withDraft } from "./maneuverDraft";
import { orbitScene } from "./orbitScene";
import { orbitTracker } from "./OrbitTracker";
import { sharedApproach } from "./rendezvous";
import { type MapPrefs, parseMapPrefs } from "./systemMap";
import { useFlightPlan } from "./useFlightPlan";

export interface OrbitMapConfig {
  /** Laps of ground track to predict; 0 hides it. */
  trackOrbits: number;
}
const TRACK_CHOICES = [0, 1, 2, 3, 5];
export const parseOrbitMap = (raw: Record<string, unknown>): OrbitMapConfig => ({
  trackOrbits: TRACK_CHOICES.includes(raw.trackOrbits as number) ? (raw.trackOrbits as number) : 2,
});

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
  const approaches = useService(sharedApproach);

  const others = allCraft.filter((c) => c.id !== followed);
  const chosen = chosenCraft(prefs.craft, others);
  const ids = chosen.map((c) => c.id).join("|");
  useEffect(() => tracker.watch(ids ? ids.split("|") : []), [tracker, ids]);

  const planned = withDraft(plan.nodes, draft);
  const { scene, notes, centre, grounded } = orbitScene({
    body,
    table: b,
    elements: raw,
    lat,
    lon,
    alt,
    speed,
    ut,
    situation: typeof situation === "string" ? situation : undefined,
    name: typeof name === "string" ? name : "",
    prefs,
    bodies,
    others,
    chosen,
    orbits,
    plan,
    nodes: planned.nodes,
    draft: planned.draft,
    trackOrbits: config.trackOrbits,
    approach: (o, legs, target, now) => approaches.get(o, legs, target, now),
  });
  return (
    <div className="screen">
      <OrbitMapCanvas scene={scene} viewKey={`${centre}:${centre === (body ?? "") && grounded}`} label={`3D orbit map of ${centre || "the body"}. ${notes.join(". ")}`} />
      <div>{notes.join(" · ")}</div>
      <MapControls prefs={prefs} onChange={setPrefs} bodies={bodies} craft={others} name={typeof name === "string" ? name : ""} home={body ?? ""} canList={canList} />
    </div>
  );
}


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
