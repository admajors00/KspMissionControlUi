import { create } from "zustand";

/**
 * Which control scheme the armed keyboard drives. One owner at a time, so W/S never means both "pitch" and
 * "wheel throttle":
 *  - "flight": W/S pitch, A/D yaw, Q/E roll, IJKL HN translation, through fly-by-wire (state/manual.ts)
 *  - "drive":  W/S wheel throttle, A/D wheel steering, B brakes, C cruise (state/drive.ts)
 */
export type ControlScheme = "flight" | "drive";

export const useControlScheme = create<{ scheme: ControlScheme }>(() => ({ scheme: "flight" }));

export function setControlScheme(scheme: ControlScheme) {
  if (useControlScheme.getState().scheme !== scheme) useControlScheme.setState({ scheme });
}

export const isScheme = (s: ControlScheme) => useControlScheme.getState().scheme === s;
