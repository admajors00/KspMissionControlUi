/**
 * Contracts between the app and the game links (Telemachus, kRPC).
 *
 * The app speaks one vocabulary: Telemachus API key strings for telemetry ("v.altitude") and Telemachus
 * action strings for commands ("f.stage", "f.setThrottle[0.5]"). Each link adapts that vocabulary to its own
 * protocol. The store and the UI depend only on these interfaces, never on a concrete link (dependency
 * inversion); each interface covers one concern, so a link implements only what it supports (interface
 * segregation).
 */
import type { OrbitState } from "../../../shared/domain/kepler";
import type { PartsDirectory } from "../../../shared/parts/types";
import type { TelemetryValue } from "../api/protocol";

export type LinkState = "idle" | "connecting" | "open" | "reconnecting" | "closed";

export type TelemetryValues = Record<string, TelemetryValue>;

/** Something that can stream telemetry for a set of keys. */
export interface TelemetrySource {
  /** Start streaming `keys`. Subscriptions are reference-counted; call the returned function to release. */
  subscribe(keys: readonly string[]): () => void;
  /** Receive batches of new values. Returns an unsubscribe function. */
  onValues(listener: (values: TelemetryValues) => void): () => void;
  /** Keys currently streaming, for diagnostics. */
  subscribedKeys(): string[];
}

export interface CommandResult {
  command: string;
  /** Value the link returned for the command, if any. */
  value: TelemetryValue | undefined;
  /** Error text when the command failed. */
  error?: string;
}

/** Something that can carry out app commands. */
export interface CommandSink {
  run(command: string): Promise<CommandResult>;
}

/** A link with a connection lifecycle. */
export interface LinkStatus {
  readonly name: string;
  getState(): LinkState;
  onState(listener: (state: LinkState) => void): () => void;
  connect(): void;
  disconnect(): void;
}

/** One craft in flight, as the craft picker shows it. */
export interface CraftInfo {
  /** Link-specific id, stable while the link stays connected. */
  id: string;
  name: string;
  type: string;
  situation: string;
  body: string;
  isActive: boolean;
  /** Within loading range of the active craft. */
  loaded: boolean;
  /** On rails: ignores control input and produces no thrust. */
  packed: boolean;
  /** Physics range in metres (0 = game default). */
  physicsRange: number;
}

/** Which craft this browser follows. `null` = whatever craft KSP has active. */
export type CraftSelection = string | null;

/** Lists craft, chooses which one this browser follows, and asks KSP to switch the active craft. */
export interface CraftDirectory {
  listCraft(): Promise<CraftInfo[]>;
  getSelection(): CraftSelection;
  getSelectionName(): string | null;
  /** The chosen craft is gone (docked, destroyed, recovered). */
  isSelectionLost(): boolean;
  /** The craft in use is KSP's active one. */
  followsActive(): boolean;
  select(id: CraftSelection): void;
  /** Id of the craft whose telemetry and commands this browser is currently using. */
  getResolvedCraftId(): string | null;
  /** Id of KSP's active craft. */
  getActiveCraftId(): string | null;
  onCraftChange(listener: () => void): () => void;
  /** Make a craft KSP's active craft (the in-game camera and keyboard follow it). */
  makeActive(id: string): Promise<void>;
  /** Keep a craft fully simulated out to `metres` from the active craft (0 = game default). */
  setPhysicsRange(id: string, metres: number): Promise<void>;
}

/** Something the active craft can target: another craft or a celestial body. */
export interface TargetInfo {
  /** Directory-specific id, stable while the link stays connected. */
  id: string;
  name: string;
  kind: "vessel" | "body";
  /** Short description for the list, e.g. "probe · Kerbin · Orbiting". */
  detail: string;
}

/** List what can be targeted and set KSP's target (it belongs to the active craft). */
export interface TargetDirectory {
  listTargets(): Promise<TargetInfo[]>;
  /** Rejects with a reason when the target couldn't be set. */
  setTarget(id: string): Promise<void>;
}

/** A celestial body, as the 3D map draws it. */
export interface BodyInfo {
  name: string;
  /** Metres. */
  radius: number;
  /** Atmosphere height, metres; undefined with none. */
  atmosphere?: number;
  /** Sidereal rotation period, seconds. */
  rotation?: number;
  /** How far it had turned (degrees, in the frame the orbits' ascending nodes are measured in) at `ut`. */
  spin?: { ut: number; angle: number };
  /** Null for the star. */
  orbit: OrbitState | null;
  /** Gravitational parameter (m³/s²), which gives the size of its sphere of influence; undefined when not known. */
  mu?: number;
}

/** The orbits of everything, not only the followed craft. */
export interface OrbitDirectory {
  listBodies(): Promise<BodyInfo[]>;
  /** Orbits of craft from the CraftDirectory, by id. Absent: the link only knows about bodies. */
  craftOrbits?(ids: readonly string[]): Promise<Record<string, OrbitState>>;
}

/** A place on a body's surface, in degrees: north and east positive, longitude -180..180. */
export interface LatLon {
  lat: number;
  lon: number;
}

/** Where a craft is over the body it's at. */
export interface SurfacePosition extends LatLon {
  body: string;
  /** Metres above sea level. */
  altitude: number;
}

/** A waypoint on the game's map: a contract's target, or one the player placed. */
export interface SurfaceWaypoint extends LatLon {
  name: string;
  body: string;
}

/** What is on the bodies' surfaces, for the ground track map. */
export interface SurfaceDirectory {
  /** Positions of craft from the CraftDirectory, by id. A craft that can't be read is left out. */
  craftPositions(ids: readonly string[]): Promise<Record<string, SurfacePosition>>;
  /** Terrain heights at the points, in order: metres above sea level, negative for the sea floor. */
  terrain(body: string, points: readonly LatLon[]): Promise<number[]>;
  /** The biome at each point, in order (the game's names: "Highlands", "Shores"…). */
  biomes(body: string, points: readonly LatLon[]): Promise<string[]>;
  /** The body has a sea (where the terrain is below 0, the surface is water). */
  hasOcean(body: string): Promise<boolean>;
  waypoints(): Promise<SurfaceWaypoint[]>;
  /** The launch sites this game has (Making History adds some, and planet packs move them). */
  launchSites(): Promise<SurfaceWaypoint[]>;
}

/** Telemetry and commands from one source, with a lifecycle. Both game links satisfy this. */
export interface GameLink extends TelemetrySource, CommandSink, LinkStatus {
  setRate(ms: number): void;
}

/** What a link can answer. */
export interface LinkCapabilities {
  providesKey(key: string): boolean;
  providesCommand(command: string): boolean;
  /** The game only takes this command for its active craft. */
  isActiveOnlyCommand(command: string): boolean;
}

/** Keys a link was asked for and doesn't know, and per-key errors (for the INCO console). */
export interface LinkDiagnostics {
  unknown: string[];
  errors: Record<string, string>;
}

/**
 * A game link as the router and the session use it: telemetry, commands and lifecycle, plus whichever optional
 * abilities it has. Adding a link is a new class with a LinkProvider (see providers.ts); nothing that uses links
 * names a concrete one.
 */
export interface RoutableLink extends GameLink {
  /** Short id, unique among links: "krpc". */
  readonly id: string;
  /** Why the link last failed, if it knows. */
  readonly lastError: string | null;
  /** Where it connects to, for the log. */
  readonly url?: string;
  /** Absent: the link answers anything, so it is the fallback for what the others don't provide. */
  readonly capabilities?: LinkCapabilities;
  /** Absent: the link always reports on, and commands, KSP's active craft. */
  readonly craft?: CraftDirectory;
  readonly targets?: TargetDirectory;
  readonly orbits?: OrbitDirectory;
  readonly surface?: SurfaceDirectory;
  /** The followed craft's parts; null while there are none to read. */
  parts?(): PartsDirectory | null;
  onDiagnostics?(listener: (d: LinkDiagnostics) => void): () => void;
}

/** Makes a link from its current settings each time the session connects. */
export interface LinkProvider {
  readonly id: string;
  /** Null while the link is switched off. */
  create(hostPort: string): RoutableLink | null;
}
