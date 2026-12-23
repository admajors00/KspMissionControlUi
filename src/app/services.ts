import { EventBus } from "../core/lib/events";
import { type KeyValueStore, type SavedSettings, savedSettings } from "../core/lib/storage";
import { LayoutStore } from "../core/layout/LayoutStore";
import { type KrpcSettings, sanitizeKrpcSettings } from "../core/links/krpc/settings";
import { krpcProvider, telemachusProvider } from "../core/links/providers";
import type { LinkProvider } from "../core/links/types";
import { ApiCatalog } from "../core/services/ApiCatalog";
import { CameraService } from "../core/services/CameraService";
import { CommandGate } from "../core/services/CommandGate";
import { CommandLog } from "../core/services/CommandLog";
import { CommandService } from "../core/services/CommandService";
import type { AppEvents } from "../core/services/events";
import { GameSession } from "../core/services/GameSession";
import { HistoryRecorder } from "../core/services/HistoryRecorder";
import { KeyboardControl } from "../core/services/KeyboardControl";
import { OpsClient } from "../core/services/OpsClient";
import { PartsService } from "../core/services/PartsService";
import { TelemetryCache } from "../core/services/TelemetryCache";

/** Everything a panel can use, made once per page (or per test) and reached with the hooks in hooks.ts. */
export interface Services {
  storage: KeyValueStore;
  events: EventBus<AppEvents>;
  /** May this browser's role command the craft? */
  gate: CommandGate;
  log: CommandLog;
  history: HistoryRecorder;
  telemetry: TelemetryCache;
  krpcSettings: SavedSettings<KrpcSettings>;
  session: GameSession;
  commands: CommandService;
  parts: PartsService;
  cameras: CameraService;
  catalog: ApiCatalog;
  ops: OpsClient;
  keyboard: KeyboardControl;
  layout: LayoutStore;
}

export interface ServiceOptions {
  storage: KeyValueStore;
  /** The game links, in order of preference. Tests pass fakes. */
  providers?: LinkProvider[];
}

/**
 * The composition root: the one place that builds the services and hands each its dependencies. Nothing connects or
 * polls until startApp (wiring.ts).
 */
export function createServices({ storage, providers }: ServiceOptions): Services {
  const events = new EventBus<AppEvents>();
  const gate = new CommandGate();
  const telemetry = new TelemetryCache();
  const log = new CommandLog(telemetry);
  const history = new HistoryRecorder();
  const krpcSettings = savedSettings(storage, "mc.krpc", sanitizeKrpcSettings);
  const session = new GameSession({
    providers: providers ?? [krpcProvider(krpcSettings.get, storage), telemachusProvider()],
    storage,
    events,
    telemetry,
    history,
    log,
  });
  return {
    storage,
    events,
    gate,
    log,
    history,
    telemetry,
    krpcSettings,
    session,
    commands: new CommandService(session, gate, log),
    parts: new PartsService(session, log, events),
    cameras: new CameraService(session, storage, telemetry),
    catalog: new ApiCatalog(session),
    ops: new OpsClient(storage, events),
    keyboard: new KeyboardControl(gate, log),
    layout: new LayoutStore(storage),
  };
}

/**
 * A service that belongs to one feature (its driving controls, its saved folders...): made the first time it's asked
 * for, one per set of services. Export the result and use it with `useService`.
 */
export function defineService<T>(make: (s: Services) => T): (s: Services) => T {
  const made = new WeakMap<Services, { value: T }>();
  return (s) => {
    let m = made.get(s);
    if (!m) made.set(s, (m = { value: make(s) }));
    return m.value;
  };
}
