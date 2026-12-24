/** kRPC vessel types that can be flown or followed: not debris, flags, asteroids or deployed science. */
export const FLYABLE: ReadonlySet<string> = new Set(["base", "lander", "plane", "probe", "relay", "rover", "ship", "station", "eva"]);
