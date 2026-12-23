import { useState } from "react";
import { useServices } from "../../app/hooks";
import { readJson, writeJson } from "../../core/lib/storage";
import { type GroundMapPrefs, parseGroundMapPrefs } from "./groundMap";

/** This map's choices, kept in this browser under the module's copy key. */
export function useGroundMapPrefs(id: string) {
  const { storage } = useServices();
  const key = `mc.groundmap.${id}`;
  const [prefs, setPrefs] = useState<GroundMapPrefs>(() => readJson(storage, key, parseGroundMapPrefs));
  const change = (p: Partial<GroundMapPrefs>) => {
    const next = { ...prefs, ...p };
    setPrefs(next);
    writeJson(storage, key, next);
  };
  return [prefs, change] as const;
}
