import { createStore } from "zustand/vanilla";
import { BODIES } from "../../../shared/domain/bodies";
import { defineService } from "../../app/services";
import { K } from "../../core/api/keys";
import { asNumber } from "../../core/api/protocol";
import type { GameSession } from "../../core/services/GameSession";
import type { TelemetryCache } from "../../core/services/TelemetryCache";
import { toLocalMetres } from "./drive";

const TRACK_MAX = 3000;
const PERIOD_MS = 250;
const KEYS = [K.surfaceSpeed, K.situation, K.lat, K.lon, K.body];

/** Mean radius (m) of a body, for turning latitude/longitude into metres; Kerbin's when it isn't a stock one. */
export const radiusOf = (body: string | null): number => BODIES[body ?? ""]?.radius ?? 600000;

export interface TripState {
  /** Odometer for this browser session, metres. */
  trip: number;
  /** Breadcrumb trail since the last trip reset: latitude/longitude in degrees, on `body`. */
  track: [number, number][];
  body: string | null;
}

/**
 * Trip odometer and breadcrumb trail: integrates ground speed and records positions whatever station is open. Only
 * counts on the ground, so a rocket ride doesn't add kilometres.
 */
export class TripRecorder {
  readonly store = createStore<TripState>(() => ({ trip: 0, track: [], body: null }));

  constructor(
    private readonly session: Pick<GameSession, "subscribe">,
    private readonly telemetry: Pick<TelemetryCache, "value">,
  ) {}

  reset() {
    this.store.setState({ trip: 0, track: [], body: null });
  }

  start(): () => void {
    const release = this.session.subscribe(KEYS);
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      this.sample(Math.min(1, (now - last) / 1000));
      last = now;
    }, PERIOD_MS);
    return () => {
      clearInterval(timer);
      release();
    };
  }

  /** Add the last `dt` seconds to the trip, and the position to the trail if the craft moved. */
  sample(dt: number) {
    const value = (k: string) => this.telemetry.value(k);
    if (!/LANDED|SPLASHED/.test(String(value(K.situation) ?? "").toUpperCase())) return;
    const v = asNumber(value(K.surfaceSpeed)) ?? 0;
    if (v > 0.05) this.store.setState((s) => ({ trip: s.trip + v * dt }));

    const lat = asNumber(value(K.lat));
    const lon = asNumber(value(K.lon));
    if (lat === undefined || lon === undefined) return;
    const b = value(K.body);
    const body = typeof b === "string" ? b : null;
    const { track, body: trackBody } = this.store.getState();
    const prev = track.at(-1);
    const moved = prev && trackBody === body ? Math.hypot(...toLocalMetres(prev, [lat, lon], radiusOf(body))) : Infinity;
    if (moved < 2) return;
    // Another body, or a jump of more than 2 km between samples (a craft switch or a quickload): start a new trail.
    this.store.setState({ body, track: moved > 2000 ? [[lat, lon]] : [...track.slice(-TRACK_MAX + 1), [lat, lon]] });
  }
}

export const tripRecorder = defineService((s) => new TripRecorder(s.session, s.telemetry));
