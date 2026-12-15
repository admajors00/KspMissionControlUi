import { useEffect } from "react";
import { create } from "zustand";
import { endpoints } from "../api/TelemachusClient";
import { JrtiCameraSource } from "../cameras/jrtiSource";
import { gatewayUrl, usesGateway } from "../links/gateway";
import { TelemachusCameraSource } from "../cameras/telemachusSource";
import type { CameraSource, CameraSourceId, FeedCamera } from "../cameras/types";
import { useMC } from "./store";

const LS_CUSTOM = "mc.cameras.custom";
const LS_JRTI = "mc.jrti";
const POLL_MS = 5000;

// ---------- JRTI settings (LINK dialog) ----------

export interface JrtiSettings {
  enabled: boolean;
  /** Blank = the Telemachus host. */
  host: string;
  port: number;
  /** Never set in the LINK dialog: `enabled` follows whether JRTI answers (see links/autoLinks.ts). */
  auto?: boolean;
}
export const DEFAULT_JRTI: JrtiSettings = { enabled: false, host: "", port: 8080, auto: true };

function loadJrti(): JrtiSettings {
  try {
    const v = JSON.parse(localStorage.getItem(LS_JRTI) ?? "null");
    if (v && typeof v === "object")
      return {
        enabled: !!v.enabled,
        host: typeof v.host === "string" ? v.host : "",
        port: Number(v.port) > 0 ? Number(v.port) : 8080,
        auto: v.auto !== false, // saved before the auto setting existed: never chosen in the dialog
      };
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_JRTI };
}

/** host:port for JRTI, defaulting the host to the one Telemachus is on. */
export function jrtiHostPort(s: JrtiSettings, telemachusHostPort: string): string {
  const host = s.host.trim() || telemachusHostPort.replace(/:\d+$/, "") || "localhost";
  return `${host}:${s.port}`;
}

// ---------- store ----------

function loadCustom(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(LS_CUSTOM) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

interface SourceStatus {
  cameras: FeedCamera[];
  ok: boolean;
  error?: string;
}

interface CamState {
  jrti: JrtiSettings;
  bySource: Partial<Record<CameraSourceId, SourceStatus>>;
  /** Telemachus camera names added by hand (hull cams its list couldn't report). */
  custom: string[];
  lastFetch: number;
}

const hasStorage = typeof localStorage !== "undefined";
export const useCameraStore = create<CamState>(() => ({
  jrti: hasStorage ? loadJrti() : { ...DEFAULT_JRTI },
  bySource: {},
  custom: hasStorage ? loadCustom() : [],
  lastFetch: 0,
}));

export function setJrtiSettings(s: JrtiSettings) {
  useCameraStore.setState({ jrti: s, bySource: { ...useCameraStore.getState().bySource, jrti: undefined } });
  try {
    localStorage.setItem(LS_JRTI, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
  void refreshCameras();
}

/** The JRTI source for these settings: direct, or through the game gateway for the host that served an HTTPS page. */
export function jrtiSource(jrti: JrtiSettings, telemachusHostPort: string): JrtiCameraSource {
  const hp = jrtiHostPort(jrti, telemachusHostPort);
  return new JrtiCameraSource({ hostPort: hp, base: usesGateway(hp) ? gatewayUrl("jrti", "https") : undefined });
}

/** The enabled sources (composition: the monitors never construct sources themselves). */
export function cameraSources(): CameraSource[] {
  const hostPort = useMC.getState().hostPort;
  const { jrti } = useCameraStore.getState();
  const out: CameraSource[] = [];
  if (jrti.enabled) out.push(jrtiSource(jrti, hostPort));
  out.push(new TelemachusCameraSource(endpoints(hostPort).http));
  return out;
}

let inflight: Promise<void> | null = null;

/** Re-read every source's camera list. Shared by every camera panel; concurrent calls collapse into one. */
export function refreshCameras(): Promise<void> {
  if (inflight) return inflight;
  const sources = cameraSources();
  inflight = Promise.all(sources.map(async (s) => [s.id, await s.list()] as const))
    .then((results) => {
      const bySource: CamState["bySource"] = {};
      for (const [id, r] of results) bySource[id] = r;
      useCameraStore.setState({ bySource, lastFetch: Date.now() });
    })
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

/**
 * One list for the switcher: JRTI streams first (when enabled), then Telemachus's cameras (or its stock flight
 * camera when the list can't be read), then names added by hand. Pure, for tests.
 */
export function mergeFeeds(bySource: CamState["bySource"], custom: string[], tm: TelemachusCameraSource): FeedCamera[] {
  const out: FeedCamera[] = [...(bySource.jrti?.cameras ?? [])];
  const tmList = bySource.telemachus?.cameras ?? [];
  out.push(...(tmList.length ? tmList : [tm.fallback()]));
  for (const name of custom) if (!out.some((c) => c.key === `telemachus:${name}`)) out.push(tm.camera(name, "manual", true));
  return out;
}

let watchers = 0;
let pollTimer: ReturnType<typeof setInterval> | null = null;

export interface CameraListView {
  cameras: FeedCamera[];
  /** Per source: did it answer, and why not. */
  status: CamState["bySource"];
  jrti: JrtiSettings;
  custom: string[];
}

/**
 * Camera list for the monitors, polled while any monitor is on screen (so new hull cams appear): JRTI and
 * Telemachus cameras plus names the operator added by hand.
 */
export function useCameraList(): CameraListView {
  const link = useMC((s) => s.link);
  const hostPort = useMC((s) => s.hostPort);
  const bySource = useCameraStore((s) => s.bySource);
  const custom = useCameraStore((s) => s.custom);
  const jrti = useCameraStore((s) => s.jrti);
  const live = link === "open" || jrti.enabled;
  useEffect(() => {
    if (!live) return;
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
  }, [live, hostPort, jrti.enabled, jrti.host, jrti.port]);
  const tm = new TelemachusCameraSource(endpoints(hostPort).http);
  return { cameras: mergeFeeds(bySource, custom, tm), status: bySource, jrti, custom };
}
