import { useEffect, useMemo } from "react";
import { useStore } from "zustand";
import { useLinkState, useServices, useSession } from "../../app/hooks";
import type { FeedCamera } from "../../core/cameras/types";
import { TELEMACHUS } from "../../core/links/ids";
import { type CameraState, type JrtiSettings, mergeFeeds, telemachusCameras } from "../../core/services/CameraService";

export interface CameraListView {
  cameras: FeedCamera[];
  /** Per source: did it answer, and why not. */
  status: CameraState["bySource"];
  jrti: JrtiSettings;
  custom: string[];
}

/**
 * Camera list for the monitors, polled while any monitor is on screen (so new hull cams appear): JRTI and
 * Telemachus cameras plus names the operator added by hand.
 */
export function useCameraList(): CameraListView {
  const { cameras } = useServices();
  const link = useLinkState(TELEMACHUS);
  const hostPort = useSession((s) => s.hostPort);
  const { bySource, custom } = useStore(cameras.store);
  const jrti = useStore(cameras.jrti.store);
  const live = link === "open" || jrti.enabled;
  useEffect(() => (live ? cameras.watch() : undefined), [cameras, live, hostPort, jrti]);
  const list = useMemo(() => mergeFeeds(bySource, custom, telemachusCameras(hostPort)), [bySource, custom, hostPort]);
  return { cameras: list, status: bySource, jrti, custom };
}
