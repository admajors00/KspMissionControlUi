import type { FeedCamera } from "./types";

/** The craft this browser follows, as far as the cameras need to know. */
export interface CameraCraft {
  /** Its name; undefined while not known yet. */
  name: string | undefined;
  /** It is KSP's active craft (Telemachus only captures that one). */
  followsActive: boolean;
}

/**
 * The cameras on this craft.
 *  - JRTI names each camera "<craft name>.<camera name>" (e.g. "Acapello kerbalism.NavCam"), so its camera is on
 *    the craft when the name starts with the craft's name and a dot.
 *  - Telemachus cameras (and names added by hand) are always on KSP's active craft.
 * While the craft's name isn't known, nothing can be matched, so every camera stays listed.
 */
export function camerasOnCraft(cameras: FeedCamera[], craft: CameraCraft): FeedCamera[] {
  const { name } = craft;
  if (!name) return cameras;
  return cameras.filter((c) => (c.source === "jrti" ? c.name.startsWith(`${name}.`) : craft.followsActive));
}
