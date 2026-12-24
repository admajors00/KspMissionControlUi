import { useEffect, useMemo } from "react";
import { useStore } from "zustand";
import { useLinkState, useNamedTelemetry, useServices, useSession } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { camerasOnCraft } from "../../core/cameras/craftFilter";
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
 * Telemachus cameras plus names the operator added by hand, only those on the craft this browser follows.
 */
export function useCameraList(): CameraListView {
  const { cameras } = useServices();
  const link = useLinkState(TELEMACHUS);
  const hostPort = useSession((s) => s.hostPort);
  const { bySource, custom } = useStore(cameras.store);
  const selectionName = useSession((s) => s.craft.selectionName);
  const followsActive = useSession((s) => s.craft.followsActive);
  const { name: activeName } = useNamedTelemetry({ name: K.name });
  const craftName = selectionName ?? (typeof activeName === "string" ? activeName : undefined);
  const jrti = useStore(cameras.jrti.store);
  const live = link === "open" || jrti.enabled;
  useEffect(() => (live ? cameras.watch() : undefined), [cameras, live, hostPort, jrti]);
  const list = useMemo(
    () => camerasOnCraft(mergeFeeds(bySource, custom, telemachusCameras(hostPort)), { name: craftName, followsActive }),
    [bySource, custom, hostPort, craftName, followsActive],
  );
  return { cameras: list, status: bySource, jrti, custom };
}
