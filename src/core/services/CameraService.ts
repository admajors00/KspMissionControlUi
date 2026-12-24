import { createStore } from "zustand/vanilla";
import { endpoints } from "../api/TelemachusClient";
import { K } from "../api/keys";
import { JrtiCameraSource } from "../cameras/jrtiSource";
import { modInstalled } from "../api/mods";
import { TelemachusCameraSource } from "../cameras/telemachusSource";
import { type CameraSource, type CameraSourceId, type FeedCamera, type RouteMemory, newRoute } from "../cameras/types";
import { PolledTask } from "../lib/polling";
import { type KeyValueStore, type SavedSettings, readJson, savedSettings, writeJson } from "../lib/storage";
import { gatewayUrl, usesGateway } from "../links/gateway";
import type { GameSession } from "./GameSession";
import type { TelemetryCache } from "./TelemetryCache";

const CUSTOM_KEY = "mc.cameras.custom";
const JRTI_KEY = "mc.jrti";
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

export function sanitizeJrti(raw: unknown): JrtiSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_JRTI };
  const v = raw as Partial<JrtiSettings>;
  return {
    enabled: !!v.enabled,
    host: typeof v.host === "string" ? v.host : "",
    port: Number(v.port) > 0 ? Number(v.port) : DEFAULT_JRTI.port,
    auto: v.auto !== false, // saved before the auto setting existed: never chosen in the dialog
  };
}

/** host:port for JRTI, defaulting the host to the one Telemachus is on. */
export function jrtiHostPort(s: JrtiSettings, telemachusHostPort: string): string {
  const host = s.host.trim() || telemachusHostPort.replace(/:\d+$/, "") || "localhost";
  return `${host}:${s.port}`;
}

/** The JRTI source for these settings: direct, or through the game gateway for the host that served an HTTPS page. */
export function jrtiSource(jrti: JrtiSettings, telemachusHostPort: string, route?: RouteMemory): JrtiCameraSource {
  const hp = jrtiHostPort(jrti, telemachusHostPort);
  return new JrtiCameraSource({ hostPort: hp, base: usesGateway(hp) ? gatewayUrl("jrti", "https") : undefined }, undefined, undefined, route);
}

// ---------- cameras ----------

interface SourceStatus {
  cameras: FeedCamera[];
  ok: boolean;
  error?: string;
}

export interface CameraState {
  /** Per source: its cameras, did it answer, and why not. */
  bySource: Partial<Record<CameraSourceId, SourceStatus>>;
  /** Telemachus camera names added by hand (hull cams its list couldn't report). */
  custom: string[];
}

/**
 * One list for the switcher: JRTI streams first (when enabled), then Telemachus's cameras (or its stock flight
 * camera when the list can't be read), then names added by hand. Pure, for tests.
 */
export function mergeFeeds(bySource: CameraState["bySource"], custom: string[], tm: TelemachusCameraSource): FeedCamera[] {
  const out: FeedCamera[] = [...(bySource.jrti?.cameras ?? [])];
  const tmList = bySource.telemachus?.cameras ?? [];
  out.push(...(tmList.length ? tmList : [tm.fallback()]));
  for (const name of custom) if (!out.some((c) => c.key === `telemachus:${name}`)) out.push(tm.camera(name, "manual", true));
  return out;
}

/** Every source's cameras, polled while any monitor is on screen (so new hull cams appear). */
export class CameraService {
  readonly store;
  readonly jrti: SavedSettings<JrtiSettings>;
  private readonly poll = new PolledTask(() => this.read(), POLL_MS);

  constructor(
    private readonly session: Pick<GameSession, "store" | "subscribe">,
    private readonly storage: KeyValueStore,
    /** Reads `a.mods`, so cameras that need a missing mod (VesselView) stay out of the list. */
    private readonly telemetry: Pick<TelemetryCache, "value">,
  ) {
    this.jrti = savedSettings(storage, JRTI_KEY, sanitizeJrti);
    this.store = createStore<CameraState>(() => ({
      bySource: {},
      custom: readJson(storage, CUSTOM_KEY, (v) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])),
    }));
  }

  setJrti(s: JrtiSettings) {
    this.jrti.set(s);
    this.store.setState((c) => ({ bySource: { ...c.bySource, jrti: undefined } }));
    void this.refresh();
  }

  /** Poll while watched, with `a.mods` subscribed so the list knows which mods can draw their cameras. */
  watch(): () => void {
    const unsubscribe = this.session.subscribe([K.mods]);
    const stop = this.poll.watch();
    return () => {
      stop();
      unsubscribe();
    };
  }
  /** Re-read every source's camera list now. */
  refresh(): Promise<void> {
    return this.poll.run();
  }

  addCustom(name: string) {
    const n = name.trim();
    const { custom } = this.store.getState();
    if (n && !custom.includes(n)) this.saveCustom([...custom, n]);
  }
  removeCustom(name: string) {
    this.saveCustom(this.store.getState().custom.filter((c) => c !== name));
  }

  private saveCustom(custom: string[]) {
    this.store.setState({ custom });
    writeJson(this.storage, CUSTOM_KEY, custom);
  }

  /** How each source last reached its mod (they're made afresh for each read, so it's kept here). */
  private readonly routes = { telemachus: newRoute(), jrti: newRoute() };

  /** The enabled sources (the monitors never construct sources themselves). */
  private sources(): CameraSource[] {
    const { hostPort } = this.session.store.getState();
    const jrti = this.jrti.get();
    const installed = (mod: string) => modInstalled(this.telemetry.value(K.mods), mod);
    return [...(jrti.enabled ? [jrtiSource(jrti, hostPort, this.routes.jrti)] : []), telemachusCameras(hostPort, installed, this.routes.telemachus)];
  }

  private async read() {
    const results = await Promise.all(this.sources().map(async (s) => [s.id, await s.list()] as const));
    this.store.setState({ bySource: Object.fromEntries(results) });
  }
}

export const telemachusCameras = (hostPort: string, installed?: (mod: string) => boolean, route?: RouteMemory) =>
  new TelemachusCameraSource(endpoints(hostPort).http, installed, route);
