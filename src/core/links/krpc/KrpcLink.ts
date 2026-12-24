import type { CommandResult, CraftDirectory, CraftInfo, CraftSelection, LinkCapabilities, LinkState, OrbitDirectory, RoutableLink, SurfaceDirectory, TargetDirectory, TargetInfo, TelemetryValues } from "../types";
import { KRPC } from "../ids";
import { type CommandRegistry, defaultCommands } from "./commandMap";
import { CraftTracker, type SelectionStore } from "./CraftTracker";
import { KrpcCommands } from "./KrpcCommands";
import { type ConnectionOptions, KrpcConnection } from "./KrpcConnection";
import { KrpcOrbits } from "./KrpcOrbits";
import { KrpcSurface } from "./KrpcSurface";
import { KrpcTelemetry } from "./KrpcTelemetry";
import type { KrpcSession } from "../../../../shared/krpc/session";
import { SITUATION_TEXT, type TelemetryRegistry, defaultTelemetry } from "./telemetryMap";
import { KrpcPartsReader } from "../../../../shared/parts/krpcParts";
import type { PartsDirectory } from "../../../../shared/parts/types";

export interface KrpcLinkOptions extends ConnectionOptions {
  /** Opens a session; injected so tests can use a fake (see session.ts for the real one). */
  open: () => Promise<KrpcSession>;
  selection: SelectionStore;
  telemetry?: TelemetryRegistry;
  commands?: CommandRegistry;
}

/**
 * Facade over the kRPC parts: connection, craft tracking, telemetry and commands. It implements the same
 * RoutableLink contract as TelemachusLink (so the router can treat both alike), plus CraftDirectory, because
 * kRPC can see and fly every craft in physics range rather than only the active one.
 */
export class KrpcLink implements RoutableLink, CraftDirectory, TargetDirectory, LinkCapabilities {
  readonly id = KRPC;
  readonly name = "KRPC";
  readonly capabilities: LinkCapabilities = this;
  readonly craft: CraftDirectory = this;
  readonly targets: TargetDirectory = this;
  readonly orbits: OrbitDirectory;
  readonly surface: SurfaceDirectory;
  private readonly connection: KrpcConnection;
  private readonly tracker: CraftTracker;
  private readonly telemetry: KrpcTelemetry;
  private readonly commands: KrpcCommands;
  private lastFollowsActive = false;
  private partsCache: { session: KrpcSession; vesselId: string; reader: KrpcPartsReader } | null = null;

  constructor(opts: KrpcLinkOptions) {
    this.connection = new KrpcConnection(opts.open, opts);
    this.tracker = new CraftTracker(opts.selection);
    this.orbits = new KrpcOrbits(() => this.connection.getSession(), (id) => this.tracker.vesselById(id));
    this.surface = new KrpcSurface(() => this.connection.getSession(), (id) => this.tracker.vesselById(id));
    const ctx = {
      session: () => this.connection.getSession(),
      craft: () => this.tracker.getHandles(),
      followsActive: () => this.tracker.followsActive(),
    };
    this.telemetry = new KrpcTelemetry(opts.telemetry ?? defaultTelemetry(), ctx);
    this.commands = new KrpcCommands(opts.commands ?? defaultCommands(), ctx);

    this.connection.onSession((s) => {
      this.telemetry.resetAll();
      void this.tracker.attach(s);
    });
    this.tracker.onHandles(() => this.telemetry.resetCraft());
    this.tracker.onChange(() => {
      const f = this.tracker.followsActive();
      if (f !== this.lastFollowsActive) {
        this.lastFollowsActive = f;
        this.telemetry.resetCraft(); // active-only keys open or close
      }
    });
  }

  // ---------- LinkStatus ----------
  getState(): LinkState {
    return this.connection.getState();
  }
  onState(l: (s: LinkState) => void): () => void {
    return this.connection.onState(l);
  }
  connect(): void {
    this.connection.connect();
  }
  disconnect(): void {
    this.connection.disconnect();
  }
  get lastError(): string | null {
    return this.connection.lastError;
  }

  // ---------- TelemetrySource / CommandSink ----------
  subscribe(keys: readonly string[]): () => void {
    return this.telemetry.subscribe(keys);
  }
  onValues(l: (v: TelemetryValues) => void): () => void {
    return this.telemetry.onValues(l);
  }
  subscribedKeys(): string[] {
    return this.telemetry.subscribedKeys();
  }
  setRate(ms: number): void {
    this.telemetry.setRate(ms);
  }
  run(command: string): Promise<CommandResult> {
    return this.commands.run(command);
  }

  // ---------- LinkCapabilities ----------
  providesKey(key: string): boolean {
    return this.telemetry.provides(key);
  }
  providesCommand(command: string): boolean {
    return this.commands.provides(command);
  }
  isActiveOnlyCommand(command: string): boolean {
    return this.commands.isActiveOnly(command);
  }

  // ---------- Parts (switchboards) ----------
  /** The followed craft's parts, or null while kRPC is down or no craft is resolved. */
  parts(): PartsDirectory | null {
    const s = this.connection.getSession();
    const h = this.tracker.getHandles();
    if (!s || !h) return null;
    const vesselId = s.idOf(h.vessel);
    if (this.partsCache?.session !== s || this.partsCache.vesselId !== vesselId)
      this.partsCache = { session: s, vesselId, reader: new KrpcPartsReader(h.vessel, (o) => s.idOf(o), s.spaceCenter) };
    return this.partsCache.reader;
  }

  // ---------- CraftDirectory ----------
  listCraft(): Promise<CraftInfo[]> {
    return this.tracker.listCraft();
  }
  getSelection(): CraftSelection {
    return this.tracker.getSelection();
  }
  getSelectionName(): string | null {
    return this.tracker.getSelectionName();
  }
  select(id: CraftSelection): void {
    this.tracker.select(id);
  }
  getResolvedCraftId(): string | null {
    return this.tracker.getResolvedId();
  }
  getActiveCraftId(): string | null {
    return this.tracker.getActiveId();
  }
  isSelectionLost(): boolean {
    return this.tracker.isLost();
  }
  followsActive(): boolean {
    return this.tracker.followsActive();
  }
  onCraftChange(l: () => void): () => void {
    return this.tracker.onChange(l);
  }
  async makeActive(id: string): Promise<void> {
    const s = this.connection.getSession();
    const v = this.tracker.vesselById(id);
    if (!s || !v) throw new Error("Craft not found");
    await s.spaceCenter.setActiveVessel(v);
    this.tracker.forgetCraftList();
  }
  async setPhysicsRange(id: string, metres: number): Promise<void> {
    const v = this.tracker.vesselById(id);
    if (!v) throw new Error("Craft not found");
    await v.setPhysicsRange(Math.max(0, metres));
  }

  // ---------- TargetDirectory ----------
  /** Every craft but the active one (it can't target itself), then every celestial body. */
  async listTargets(): Promise<TargetInfo[]> {
    const s = this.connection.getSession();
    if (!s) return [];
    const [craft, bodies] = await Promise.all([this.tracker.listCraft(), s.spaceCenter.getBodies()]);
    return [
      ...craft.filter((c) => !c.isActive).map((c): TargetInfo => ({ id: `vessel:${c.id}`, name: c.name, kind: "vessel", detail: `${c.type} · ${c.body} · ${SITUATION_TEXT[c.situation] ?? c.situation}` })),
      ...[...bodies.keys()].sort().map((name): TargetInfo => ({ id: `body:${name}`, name, kind: "body", detail: "" })),
    ];
  }
  async setTarget(id: string): Promise<void> {
    const s = this.connection.getSession();
    if (!s) throw new Error("kRPC not connected");
    if (id.startsWith("vessel:")) {
      const v = this.tracker.vesselById(id.slice("vessel:".length));
      if (!v) throw new Error("Craft not found");
      await s.spaceCenter.setTargetVessel(v);
    } else if (id.startsWith("body:")) {
      const b = (await s.spaceCenter.getBodies()).get(id.slice("body:".length));
      if (!b) throw new Error("Body not found");
      await s.spaceCenter.setTargetBody(b);
    } else throw new Error(`Unknown target ${id}`);
  }
}
