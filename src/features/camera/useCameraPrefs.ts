import { useSavedPrefs } from "../../app/hooks";
import { parsePrefs } from "./cameraPrefs";

/** Where each monitor keeps its camera, rate and size (a prefix: its id follows). */
export const CAMERA_PREFS = "mc.cam.";

/** This monitor's camera, rate and size, kept in this browser under its id. */
export const useCameraPrefs = (id: string) => useSavedPrefs(CAMERA_PREFS + id, (raw) => parsePrefs(raw));
