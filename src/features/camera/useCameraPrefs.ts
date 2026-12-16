import { useCallback, useEffect, useState } from "react";
import { useServices } from "../../app/hooks";
import { readJson, writeJson } from "../../core/lib/storage";
import { type CamPrefs, parsePrefs } from "./cameraPrefs";

/** This monitor's camera, rate and size, kept in this browser under its id. */
export function useCameraPrefs(id: string) {
  const { storage } = useServices();
  const key = `mc.cam.${id}`;
  const [prefs, setPrefs] = useState<CamPrefs>(() => readJson(storage, key, (raw) => parsePrefs(raw)));
  useEffect(() => writeJson(storage, key, prefs), [storage, key, prefs]);
  const patch = useCallback((p: Partial<CamPrefs>) => setPrefs((cur) => ({ ...cur, ...p })), []);
  return [prefs, patch] as const;
}
