import { createStore } from "zustand/vanilla";
import { type ClientMsg, type MissionEvent, OPS_PATH, type PublicState, type ServerMsg, type SimSupState } from "../../../shared/ops/protocol";
import { type Role, type RoleDef, permsOf } from "../../../shared/ops/roles";
import type { PartInfo } from "../../../shared/parts/types";
import { DEFAULT_CONFIG } from "../layout/defaults";
import type { EventBus } from "../lib/events";
import { type KeyValueStore, readJson, writeJson } from "../lib/storage";
import type { AppEvents } from "./events";

const IDENTITY_KEY = "mc.ops.me";
const MAX_RETRIES = 8;
/** As many as the hub keeps. */
const MAX_EVENTS = 3000;

export interface OpsState {
  connected: boolean;
  /** This browser's client id on the hub. */
  id: string | null;
  /** This browser runs on the game PC (the hub says so): it may edit roles and save the default layout. */
  local: boolean;
  /** Saved identity: rejoins with it after a reconnect. */
  identity: { name: string; role: Role } | null;
  pub: PublicState | null;
  sim: SimSupState | null;
  /** The mission log as the hub lets this browser see it (secret events for SimSup, or after the debrief). */
  events: MissionEvent[];
  simParts: Record<string, { parts: PartInfo[]; candidates: Record<string, string[]> }>;
  lastError: string | null;
}

/** This browser's role; undefined with no hub or before joining. */
export const myRole = (s: OpsState): Role | undefined => s.pub?.roster.find((m) => m.id === s.id)?.role;
/** The live role table (the hub's), or the default config's with no hub. */
export const roleTable = (s: OpsState): RoleDef[] => s.pub?.roles ?? DEFAULT_CONFIG.roles;

/** The store change each server message makes. */
const REDUCE: { [T in ServerMsg["t"]]: (m: Extract<ServerMsg, { t: T }>, s: OpsState) => Partial<OpsState> } = {
  hello: (m) => ({ id: m.id, local: !!m.local }),
  state: (m) => ({ pub: m.state }),
  simsup: (m) => ({ sim: m.state }),
  events: (m, s) => ({ events: m.reset ? m.events : [...s.events, ...m.events].slice(-MAX_EVENTS) }),
  "sim.parts": (m, s) => ({ simParts: { ...s.simParts, [m.craftId]: { parts: m.parts, candidates: m.candidates } } }),
  error: (m) => ({ lastError: m.text }),
};

function pageOpsUrl(): string | null {
  if (typeof location === "undefined" || !/^https?:$/.test(location.protocol)) return null;
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${OPS_PATH}`;
}

/**
 * This browser's link to the mission operations hub (`/__ops` on the dev or preview server): who's on which
 * console, polls, flight rules, the mission log and, for SIMSUP, the fault engine. With no hub (the
 * Telemachus-served packaged build) everything still works solo: no roles, EASY difficulty.
 */
export class OpsClient {
  readonly store;
  private ws: WebSocket | null = null;
  private retry = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly storage: KeyValueStore,
    events: EventBus<AppEvents>,
    private readonly url: () => string | null = pageOpsUrl,
  ) {
    this.store = createStore<OpsState>(() => ({
      connected: false,
      id: null,
      local: false,
      identity: readJson(storage, IDENTITY_KEY, (raw) => {
        const v = raw as { name?: unknown; role?: unknown } | null | undefined;
        return v && typeof v.name === "string" && typeof v.role === "string" ? { name: v.name, role: v.role } : null;
      }),
      pub: null,
      sim: null,
      events: [],
      simParts: {},
      lastError: null,
    }));
    let last = { role: null as string | null, mayCommand: true };
    this.store.subscribe((s) => {
      const role = myRole(s) ?? null;
      const mayCommand = role === null || permsOf(roleTable(s), role).command;
      if (role === last.role && mayCommand === last.mayCommand) return;
      last = { role, mayCommand };
      events.emit("role.changed", last);
    });
  }

  /** Connect, and keep trying for a while. Returns the function that disconnects. */
  start(): () => void {
    this.retry = 0;
    this.open();
    return () => this.stop();
  }

  send(m: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  /** Take a console (and remember it for the next visit). */
  join(name: string, role: Role) {
    const identity = { name: name.trim().slice(0, 24) || "Anonymous", role };
    this.store.setState({ identity });
    writeJson(this.storage, IDENTITY_KEY, identity);
    this.send({ t: "join", ...identity });
  }

  private stop() {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    const ws = this.ws;
    this.ws = null; // before closing, so its close event doesn't reconnect
    ws?.close();
    this.store.setState({ connected: false, id: null, sim: null, local: false });
  }

  private open() {
    const url = this.url();
    if (!url) return;
    const sock = new WebSocket(url);
    this.ws = sock;
    sock.onopen = () => {
      if (this.ws !== sock) return;
      this.retry = 0;
      this.store.setState({ connected: true, lastError: null });
      const me = this.store.getState().identity;
      if (me) this.send({ t: "join", name: me.name, role: me.role });
    };
    sock.onmessage = (ev) => {
      if (this.ws !== sock) return;
      let m: ServerMsg;
      try {
        m = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      const reduce = REDUCE[m.t] as ((m: ServerMsg, s: OpsState) => Partial<OpsState>) | undefined;
      if (reduce) this.store.setState((s) => reduce(m, s));
    };
    sock.onclose = () => {
      if (this.ws !== sock) return;
      this.ws = null;
      this.store.setState({ connected: false, id: null, sim: null, local: false });
      // No hub here (packaged build) gives up quickly; a dev server that restarted comes back.
      if (++this.retry > MAX_RETRIES) return;
      this.retryTimer = setTimeout(() => this.open(), Math.min(15000, 1000 * 2 ** Math.min(this.retry, 4)));
    };
  }
}
