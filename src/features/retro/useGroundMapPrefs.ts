import { useSavedPrefs } from "../../app/hooks";
import { parseGroundMapPrefs } from "./groundMap";

/** Where each copy of the ground map keeps its choices (a prefix: the copy key follows). */
export const GROUND_MAP_PREFS = "mc.groundmap.";

/** This map's choices, kept in this browser under the module's copy key. */
export const useGroundMapPrefs = (id: string) => useSavedPrefs(GROUND_MAP_PREFS + id, parseGroundMapPrefs);
