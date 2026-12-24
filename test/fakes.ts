import { defaultScenarios } from "../server/fault/registry";
import type { PublicState } from "../shared/ops/protocol";
import { DEFAULT_ROLES, SINGLE_PLAYER } from "../shared/ops/roles";
import type { PartsDirectory } from "../shared/parts/types";
import type { CraftDirectory, LinkProvider, LinkState, OrbitDirectory, RoutableLink, SurfaceDirectory, TargetDirectory, TelemetryValues } from "../src/core/links/types";
import { K } from "../src/core/api/keys";
import { KRPC } from "../src/core/links/ids";
import { memoryStorage } from "../src/core/lib/storage";
import { createServices, type Services } from "../src/app/services";

/** A game link that records what it's asked and lets the test say what comes back. */
export class FakeLink implements RoutableLink {
  readonly id: string = "telemachus";
  readonly name: string = "TELEMACHUS";
  readonly lastError = null;
  readonly commands: string[] = [];
  private state: LinkState = "idle";
  private readonly keys = new Map<string, number>();
  private readonly stateListeners = new Set<(s: LinkState) => void>();
  private readonly valueListeners = new Set<(v: TelemetryValues) => void>();

  getState() {
    return this.state;
  }
  setState(s: LinkState) {
    this.state = s;
    for (const l of this.stateListeners) l(s);
  }
  push(v: TelemetryValues) {
    for (const l of this.valueListeners) l(v);
  }
  onState(l: (s: LinkState) => void) {
    this.stateListeners.add(l);
    return () => void this.stateListeners.delete(l);
  }
  onValues(l: (v: TelemetryValues) => void) {
    this.valueListeners.add(l);
    return () => void this.valueListeners.delete(l);
  }
  subscribe(keys: readonly string[]) {
    for (const k of keys) this.keys.set(k, (this.keys.get(k) ?? 0) + 1);
    return () => {
      for (const k of keys) {
        const n = (this.keys.get(k) ?? 0) - 1;
        if (n > 0) this.keys.set(k, n);
        else this.keys.delete(k);
      }
    };
  }
  subscribedKeys() {
    return [...this.keys.keys()];
  }
  async run(command: string) {
    this.commands.push(command);
    return { command, value: 0 };
  }
  connect() {
    this.setState("open");
  }
  disconnect() {
    this.setState("closed");
  }
  setRate() {}
}

/** As if the hub had answered and this browser had taken the all-permissions role. */
export function joinHub(s: Services): void {
  const pub: PublicState = {
    roster: [{ id: "C1", name: "Jeb", role: SINGLE_PLAYER, joinedAt: 0 }],
    poll: null,
    pollHistory: [],
    rules: ["ABORT BELOW 10% EC"],
    difficulty: "easy",
    missionStart: null,
    events: [],
    debriefPublished: false,
    engine: { state: "idle" },
    roles: DEFAULT_ROLES,
  };
  s.ops.store.setState({ connected: true, id: "C1", pub, sim: { scenarios: defaultScenarios().list().map((x) => x.info), faults: [], craft: [], events: [], cascade: false } });
}

/** Every mod Telemachus can report, all installed. */
export const ALL_MODS = { far: true, mechjeb: true, scansat: true, rpm: true, realchute: true, kos: true, vesselview: true, astrogator: true, principia: true, kerbalism: true };

/** As if the kRPC link were switched on and open (no real link behind it). */
export function openKrpc(s: Services): void {
  const krpc = { id: KRPC, label: "KRPC", state: "open" as const, error: null, fallback: false };
  s.session.store.setState((st) => ({ links: { ...st.links, [KRPC]: krpc } }));
}

/** Everything a module can require: the hub joined as the all-permissions role, kRPC open and every mod installed. */
export function meetEverything(s: Services): void {
  joinHub(s);
  openKrpc(s);
  s.telemetry.receive({ [K.mods]: ALL_MODS });
}

/**
 * A kRPC link that connects but whose every call fails, as with an old kRPC, a game between scenes, or a craft out of
 * physics range. Everything that uses kRPC must keep working beside it (docs/CODE_STANDARDS.md, "Optional mods").
 */
export class FailingKrpcLink extends FakeLink {
  override readonly id = KRPC;
  override readonly name = "KRPC";
  readonly calls: string[] = [];
  private fail = <T>(what: string) => (): Promise<T> => {
    this.calls.push(what);
    return Promise.reject(new Error(`kRPC: ${what} failed`));
  };
  readonly capabilities = { providesKey: () => false, providesCommand: () => false, isActiveOnlyCommand: () => false };
  readonly craft: CraftDirectory = {
    listCraft: this.fail("listCraft"),
    getSelection: () => null,
    getSelectionName: () => null,
    isSelectionLost: () => false,
    followsActive: () => true,
    select: () => {},
    getResolvedCraftId: () => null,
    getActiveCraftId: () => null,
    onCraftChange: () => () => {},
    makeActive: this.fail("makeActive"),
    setPhysicsRange: this.fail("setPhysicsRange"),
  };
  readonly targets: TargetDirectory = { listTargets: this.fail("listTargets"), setTarget: this.fail("setTarget") };
  readonly orbits: OrbitDirectory = { listBodies: this.fail("listBodies"), craftOrbits: this.fail("craftOrbits") };
  readonly surface: SurfaceDirectory = {
    craftPositions: this.fail("craftPositions"),
    terrain: this.fail("terrain"),
    biomes: this.fail("biomes"),
    hasOcean: this.fail("hasOcean"),
    waypoints: this.fail("waypoints"),
    launchSites: this.fail("launchSites"),
  };
  parts(): PartsDirectory {
    return { readParts: this.fail("readParts"), apply: this.fail("apply") };
  }
  override async run(command: string): Promise<never> {
    this.commands.push(command);
    throw new Error(`kRPC: ${command} failed`);
  }
}

/** The app's services on a fake game and memory storage. `links` collects one link per connect. */
export function fakeServices(saved: Record<string, string> = {}, more: LinkProvider[] = []): { services: Services; links: FakeLink[] } {
  const links: FakeLink[] = [];
  const provider: LinkProvider = {
    id: "telemachus",
    create() {
      const l = new FakeLink();
      links.push(l);
      return l;
    },
  };
  return { services: createServices({ storage: memoryStorage(saved), providers: [...more, provider] }), links };
}
