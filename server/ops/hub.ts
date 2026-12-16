import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";
import { type ClientMsg, OPS_PATH, type ServerMsg, type SimSupState } from "../../shared/ops/protocol";
import { type RoleDef, sanitizeRoles } from "../../shared/ops/roles";
import { isLocalRequest, readConfig, writeConfigSections } from "../config/file";
import { FaultEngine } from "../fault/engine";
import { KrpcGame } from "../fault/krpcGame";
import { type ScenarioRegistry, defaultScenarios } from "../fault/registry";
import { type ConnectGame, GameConnection } from "./GameConnection";
import { dispatch } from "./handlers/index";
import type { HubContext } from "./handlers/types";
import { Mission } from "./mission";

interface Client {
  id: string;
  ws: WebSocket;
  /** On the game PC: may edit roles. */
  local: boolean;
}

export interface HubOptions {
  /** Starting role table (default: config/default-ui.json, else the built-in table). */
  roles?: RoleDef[];
  /** Persist an edited role table (default: write it into config/default-ui.json). */
  saveRoles?: (roles: RoleDef[]) => void;
}

/**
 * The mission operations hub, served by the dev server on `/__ops`. Every browser joins it with a name and a
 * role; it shares the roster, polls, flight rules, difficulty and the mission log, and runs SimSup's fault
 * engine over its own kRPC connection. Fault details go only to SIMSUP clients until the debrief is published.
 *
 * This class is the transport: sockets, broadcasting and timers. What each message does, and who may send it, is in
 * handlers/.
 */
export class OpsHub {
  readonly mission: Mission;
  readonly engine: FaultEngine;
  private readonly connection: GameConnection;
  private readonly ctx: HubContext;
  private readonly wss = new WebSocketServer({ noServer: true });
  private readonly clients = new Map<string, Client>();
  private seq = 0;
  private pending: ReturnType<typeof setTimeout> | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];

  constructor(
    private readonly registry: ScenarioRegistry = defaultScenarios(),
    connectGame: ConnectGame = KrpcGame.connect,
    opts: HubOptions = {},
  ) {
    this.mission = new Mission(Date.now, opts.roles ?? sanitizeRoles(readConfig().roles));
    this.connection = new GameConnection(
      connectGame,
      (status) => {
        this.mission.engine = status;
        this.changed();
      },
      () => this.changed(),
    );
    this.engine = new FaultEngine(
      registry,
      () => this.connection.game,
      (e) => {
        this.mission.event(e);
        this.changed();
      },
      () => this.changed(),
    );
    this.ctx = {
      mission: this.mission,
      engine: this.engine,
      connection: this.connection,
      scenarios: registry,
      saveRoles: opts.saveRoles ?? ((roles) => writeConfigSections({ roles })),
    };
    this.wss.on("connection", (ws: WebSocket, req: IncomingMessage) => this.onConnection(ws, isLocalRequest(req)));
    this.timers.push(setInterval(() => void this.engine.tick(), 1000));
    this.timers.push(setInterval(() => void this.connection.refreshCraft(), 5000));
  }

  /** Take over WebSocket upgrades on `/__ops` from an http server (Vite's dev or preview server). */
  attach(server: Server | null | undefined) {
    server?.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      if (!(req.url ?? "").startsWith(OPS_PATH)) return; // leave Vite's HMR socket alone
      this.wss.handleUpgrade(req, socket, head, (ws) => this.wss.emit("connection", ws, req));
    });
  }

  dispose() {
    for (const t of this.timers) clearInterval(t);
    this.connection.close();
    this.wss.close();
  }

  private onConnection(ws: WebSocket, local: boolean) {
    const id = `C${++this.seq}`;
    const c: Client = { id, ws, local };
    this.clients.set(id, c);
    this.send(c, { t: "hello", id, local });
    this.send(c, { t: "state", state: this.mission.publicState() });
    ws.on("message", (data) => {
      let msg: ClientMsg;
      try {
        msg = JSON.parse(String(data));
      } catch {
        return;
      }
      void this.onMessage(c, msg).catch((e) => this.send(c, { t: "error", text: String((e as Error).message ?? e) }));
    });
    ws.on("close", () => {
      this.clients.delete(id);
      this.mission.leave(id);
      this.changed();
    });
  }

  private async onMessage(c: Client, msg: ClientMsg) {
    await dispatch(this.ctx, { id: c.id, local: c.local, me: this.mission.roster.get(c.id), reply: (m) => this.send(c, m) }, msg);
    this.changed();
  }

  simSupState(): SimSupState {
    return {
      scenarios: this.registry.list().map((s) => s.info),
      faults: this.engine.views(),
      craft: this.connection.craft,
      events: this.mission.events,
      cascade: this.engine.getCascade(),
    };
  }

  private changed() {
    if (this.pending) return;
    this.pending = setTimeout(() => {
      this.pending = null;
      const pub: ServerMsg = { t: "state", state: this.mission.publicState() };
      const sim: ServerMsg = { t: "simsup", state: this.simSupState() };
      for (const c of this.clients.values()) {
        this.send(c, pub);
        if (this.mission.perms(c.id).simsup) this.send(c, sim);
      }
    }, 80);
  }

  private send(c: Client, m: ServerMsg) {
    if (c.ws.readyState === c.ws.OPEN) c.ws.send(JSON.stringify(m));
  }
}
