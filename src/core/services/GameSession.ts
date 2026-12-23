import { createStore } from "zustand/vanilla";
import { K } from "../api/keys";
import type { EventBus } from "../lib/events";
import type { KeyValueStore } from "../lib/storage";
import { defaultHostPort } from "../links/host";
import { LinkRouter } from "../links/LinkRouter";
import type { CommandResult, CommandSink, CraftDirectory, LinkProvider, LinkState, OrbitDirectory, RoutableLink, SurfaceDirectory, TargetDirectory } from "../links/types";
import type { PartsDirectory } from "../../../shared/parts/types";
import type { CommandLog } from "./CommandLog";
import type { AppEvents } from "./events";
import type { HistoryRecorder } from "./HistoryRecorder";
import type { TelemetryCache } from "./TelemetryCache";

const HOST_KEY = "mc.hostPort";
const RATE_KEY = "mc.rate";

/** Keys the shell always wants, regardless of the open station. */
const CORE_KEYS = [K.paused, K.ut, K.missionTime, K.name, K.body, K.situation, K.version, K.mods, K.isPaused, K.warpRate];
/** Plotable keys recorded from connect, so charts show history when a station opens. */
const CORE_CHARTS = [K.altitude, K.surfaceSpeed, K.geeForce, K.throttle, K.dynPressure, K.hottestPartTemp];

export interface LinkView {
  id: string;
  label: string;
  state: LinkState;
  error: string | null;
  /** The main link, which answers whatever the others don't. */
  fallback: boolean;
}

/** This browser's craft, as the link that can follow one sees it. */
export interface CraftView {
  /** null = follow KSP's active craft. */
  selection: string | null;
  selectionName: string | null;
  resolvedId: string | null;
  activeId: string | null;
  followsActive: boolean;
  lost: boolean;
}

export interface SessionState {
  hostPort: string;
  /** Downlink period, ms. */
  rate: number;
  /** The links in use, by id. One that is switched off isn't here. */
  links: Record<string, LinkView>;
  craft: CraftView;
  /** Bumped on every connect. */
  gen: number;
}

const NO_CRAFT: CraftView = { selection: null, selectionName: null, resolvedId: null, activeId: null, followsActive: true, lost: false };

/** The state of one link: "idle" while it's switched off. */
export const linkState = (s: SessionState, id: string): LinkState => s.links[id]?.state ?? "idle";
export const anyLinkOpen = (s: SessionState): boolean => Object.values(s.links).some((l) => l.state === "open");

export interface SessionDeps {
  /** In order of preference; see links/routing.ts. */
  providers: readonly LinkProvider[];
  storage: KeyValueStore;
  events: EventBus<AppEvents>;
  telemetry: TelemetryCache;
  history: HistoryRecorder;
  log: CommandLog;
}

interface Subscription {
  keys: readonly string[];
  release?: () => void;
}

/**
 * The connection to the game: makes the links, routes between them, and feeds telemetry to the cache and the charts.
 * Subscriptions outlive connections: they move to the new links each time the operator reconnects.
 */
export class GameSession implements CommandSink {
  readonly store;
  private links: RoutableLink[] = [];
  private router: LinkRouter | null = null;
  private readonly subscriptions = new Set<Subscription>();
  private offs: (() => void)[] = [];

  constructor(private readonly deps: SessionDeps) {
    const { storage, history } = deps;
    this.store = createStore<SessionState>(() => ({
      hostPort: storage.get(HOST_KEY) || defaultHostPort(),
      rate: Number(storage.get(RATE_KEY)) || 250,
      links: {},
      craft: NO_CRAFT,
      gen: 0,
    }));
    history.track(...CORE_CHARTS);
    this.subscribe([...CORE_KEYS, ...CORE_CHARTS]);
  }

  // ---------- lifecycle ----------

  /** Where Telemachus is ("host:port"), from the next connect on. The other links default to the same host. */
  setHost(hostPort: string) {
    this.deps.storage.set(HOST_KEY, hostPort);
    this.store.setState({ hostPort });
  }

  /** (Re)connect every link that is switched on, with its current settings. */
  connect() {
    const { providers, telemetry, history } = this.deps;
    const { hostPort } = this.store.getState();
    this.disconnect();
    telemetry.reset();
    history.clear();

    this.links = providers.map((p) => p.create(hostPort)).filter((l): l is RoutableLink => l !== null);
    const views = this.links.map((l): LinkView => ({ id: l.id, label: l.name, state: l.getState(), error: null, fallback: !l.capabilities }));
    this.store.setState((s) => ({ gen: s.gen + 1, craft: NO_CRAFT, links: Object.fromEntries(views.map((v) => [v.id, v])) }));

    for (const l of this.links) this.watch(l);
    const router = new LinkRouter(this.links);
    this.router = router;
    this.offs.push(
      router.onValues((v) => {
        history.record(v);
        telemetry.receive(v);
      }),
    );
    for (const s of this.subscriptions) s.release = router.subscribe(s.keys);
    for (const l of this.links) l.connect();
  }

  disconnect() {
    for (const off of this.offs) off();
    this.offs = [];
    for (const s of this.subscriptions) {
      s.release?.();
      s.release = undefined;
    }
    this.router?.dispose();
    this.router = null;
    for (const l of this.links) l.disconnect();
    this.links = [];
  }

  private watch(link: RoutableLink) {
    const { telemetry, log, events } = this.deps;
    link.setRate(this.store.getState().rate);
    this.offs.push(
      link.onState((state) => {
        const error = link.lastError;
        this.store.setState((s) => ({ links: { ...s.links, [link.id]: { ...s.links[link.id], state, error } } }));
        const detail = state !== "open" && error ? error : link.url;
        log.add("sys", `${link.name} ${state.toUpperCase()}${detail ? ` — ${detail}` : ""}`);
        events.emit("link.state", { id: link.id, state });
      }),
    );
    if (link.onDiagnostics) this.offs.push(link.onDiagnostics((d) => telemetry.setDiagnostics(d)));
    if (link.craft) this.offs.push(link.craft.onCraftChange(() => this.onCraft(link.craft!)));
  }

  private onCraft(dir: CraftDirectory) {
    const prev = this.store.getState().craft.resolvedId;
    const craft: CraftView = {
      selection: dir.getSelection(),
      selectionName: dir.getSelectionName(),
      resolvedId: dir.getResolvedCraftId(),
      activeId: dir.getActiveCraftId(),
      followsActive: dir.followsActive(),
      lost: dir.isSelectionLost(),
    };
    this.store.setState({ craft });
    // A different craft: its history isn't this one's.
    if (craft.resolvedId !== prev) this.deps.history.clear();
  }

  // ---------- telemetry and commands ----------

  /** Stream `keys` until the returned function is called, across reconnects. */
  subscribe(keys: readonly string[]): () => void {
    const s: Subscription = { keys, release: this.router?.subscribe(keys) };
    this.subscriptions.add(s);
    return () => {
      s.release?.();
      s.release = undefined;
      this.subscriptions.delete(s);
    };
  }
  subscribedKeys(): string[] {
    return this.router?.subscribedKeys() ?? [];
  }
  /** Run a command without logging it (high-rate stick and wheel input, one-off reads). See CommandService for the rest. */
  async run(command: string): Promise<CommandResult> {
    return this.router?.run(command) ?? { command, value: undefined, error: "NO LINK" };
  }
  setRate(rate: number) {
    this.store.setState({ rate });
    this.deps.storage.set(RATE_KEY, String(rate));
    for (const l of this.links) l.setRate(rate);
    this.deps.log.add("up", `RATE ${rate} MS`);
  }

  // ---------- what only some links can do ----------

  isOpen(id: string): boolean {
    return linkState(this.store.getState(), id) === "open";
  }
  /** Name of the craft in use: the chosen one, else KSP's active craft. */
  craftName(): string | undefined {
    const name = this.deps.telemetry.value(K.name);
    return this.store.getState().craft.selectionName ?? (typeof name === "string" ? name : undefined);
  }
  /** Craft listing and selection, when a link that can is in use. */
  craftDirectory(): CraftDirectory | null {
    return this.links.find((l) => l.craft)?.craft ?? null;
  }
  /** A link that can read parts is connected (there may still be no craft to read). */
  canReadParts(): boolean {
    return this.links.some((l) => l.parts && l.getState() === "open");
  }
  /** The followed craft's parts; null while no link can read them. */
  parts(): PartsDirectory | null {
    for (const l of this.links) {
      const p = l.parts?.();
      if (p) return p;
    }
    return null;
  }
  /** Targets from the preferred connected link (kRPC: craft and bodies; Telemachus: bodies). */
  targets(): TargetDirectory | null {
    const able = this.links.filter((l) => l.targets);
    return (able.find((l) => l.getState() === "open") ?? able.at(-1))?.targets ?? null;
  }
  /** Orbits of bodies (and craft, through kRPC) from the preferred connected link; null while none is. */
  orbits(): OrbitDirectory | null {
    return this.links.find((l) => l.orbits && l.getState() === "open")?.orbits ?? null;
  }
  /** Craft positions, terrain and waypoints from a connected link (kRPC); null while none is. */
  surface(): SurfaceDirectory | null {
    return this.links.find((l) => l.surface && l.getState() === "open")?.surface ?? null;
  }
}
