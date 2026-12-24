/**
 * The launch sites every stock game has, for when kRPC can't list the game's own (SurfaceDirectory.launchSites,
 * which also has Making History's Woomerang and Dessert when that DLC is installed). Degrees, north and east positive.
 */
export const LAUNCH_SITES: readonly { name: string; body: string; lat: number; lon: number }[] = [
  { name: "KSC", body: "Kerbin", lat: -0.0972, lon: -74.5577 },
  { name: "Island Airfield", body: "Kerbin", lat: -1.5236, lon: -71.9099 },
];

/** The Space Center, which the 3D map marks on Kerbin. */
export const KSC = LAUNCH_SITES[0];
