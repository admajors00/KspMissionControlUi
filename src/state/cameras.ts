import { useEffect } from "react";
import { create } from "zustand";
import { CameraInfo, DEFAULT_CAMERA, listCameras, mergeCameras, snapshotUrl } from "../api/cameras";
import { endpoints } from "../api/TelemachusClient";
import { useMC } from "./store";

const LS_CUSTOM = "mc.cameras.custom";
const POLL_MS = 10000;

function loadCustom(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(LS_CUSTOM) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

interface CamState {
  server: CameraInfo[];
  /** Whether the last list came from Telemachus (false = CORS-blocked or unreachable, fallback shown). */
  fromServer: boolean;
  custom: string[];
  lastFetch: number;
}

export const useCameraStore = create<CamState>(() => ({
  server: [],
  fromServer: false,
  custom: typeof localStorage !== "undefined" ? loadCustom() : [],
  lastFetch: 0,
}));

let inflight: Promise<void> | null = null;

/** Re-read `/telemachus/cameras`. Shared by every camera panel; concurrent calls collapse into one fetch. */
export function refreshCameras(): Promise<void> {
  if (inflight) return inflight;
  const http = endpoints(useMC.getState().hostPort).http;
  inflight = listCameras(http)
    .then((r) => useCameraStore.setState({ server: r.cameras, fromServer: r.fromServer, lastFetch: Date.now() }))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

function saveCustom(custom: string[]) {
  useCameraStore.setState({ custom });
  try {
    localStorage.setItem(LS_CUSTOM, JSON.stringify(custom));
  } catch {
    /* storage unavailable */
  }
}

export function addCustomCamera(name: string) {
  const n = name.trim();
  if (!n) return;
  const { custom } = useCameraStore.getState();
  if (!custom.includes(n)) saveCustom([...custom, n]);
}

export function removeCustomCamera(name: string) {
  saveCustom(useCameraStore.getState().custom.filter((c) => c !== name));
}

let watchers = 0;
let pollTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Camera list for the switcher: Telemachus's list (polled while any camera panel is open, so hull cams that
 * come online appear) plus names the operator added by hand.
 */
export function useCameraList(): { cameras: CameraInfo[]; fromServer: boolean; custom: string[] } {
  const link = useMC((s) => s.link);
  const hostPort = useMC((s) => s.hostPort);
  const server = useCameraStore((s) => s.server);
  const fromServer = useCameraStore((s) => s.fromServer);
  const custom = useCameraStore((s) => s.custom);
  useEffect(() => {
    if (link !== "open") return;
    watchers++;
    void refreshCameras();
    if (!pollTimer) pollTimer = setInterval(() => void refreshCameras(), POLL_MS);
    return () => {
      watchers--;
      if (watchers === 0 && pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };
  }, [link, hostPort]);
  const http = endpoints(hostPort).http;
  const base = server.length ? server : [{ name: DEFAULT_CAMERA, type: "FlightCamera", url: snapshotUrl(http, DEFAULT_CAMERA) }];
  return { cameras: mergeCameras(base, custom, http), fromServer, custom };
}
