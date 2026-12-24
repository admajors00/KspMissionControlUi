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
  /** What it has been sent, so a change sends only what's new. */
  sent: { state: string; sim: string; log: { epoch: number; secret: boolean; lastId: number } | null };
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
    const c: Client = { id, ws, local, sent: { state: "", sim: "", log: null } };
    this.clients.set(id, c);
    this.send(c, { t: "hello", id, local });
    this.update(c, JSON.stringify({ t: "state", state: this.mission.publicState() } satisfies ServerMsg), "");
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
      cascade: this.engine.getCascade(),
    };
  }

  private changed() {
    if (this.pending) return;
    this.pending = setTimeout(() => {
      this.pending = null;
      const pub = JSON.stringify({ t: "state", state: this.mission.publicState() } satisfies ServerMsg);
      const sim = JSON.stringify({ t: "simsup", state: this.simSupState() } satisfies ServerMsg);
      for (const c of this.clients.values()) this.update(c, pub, sim);
    }, 80);
  }

  /** Send a browser what changed since it was last sent anything: the states only if different, and new log events. */
  private update(c: Client, pub: string, sim: string) {
    const simsup = this.mission.perms(c.id).simsup;
    if (pub !== c.sent.state) this.sendRaw(c, (c.sent.state = pub));
    if (simsup && sim && sim !== c.sent.sim) this.sendRaw(c, (c.sent.sim = sim));
    if (!simsup) c.sent.sim = "";
    const secret = simsup || this.mission.debriefPublished;
    const log = c.sent.log;
    const reset = !log || log.epoch !== this.mission.logEpoch || log.secret !== secret;
    const events = this.mission.visibleEvents(secret, reset ? 0 : log.lastId);
    if (reset || events.length) this.send(c, { t: "events", events, reset });
    c.sent.log = { epoch: this.mission.logEpoch, secret, lastId: this.mission.events.at(-1)?.id ?? (reset ? 0 : log.lastId) };
  }

  private send(c: Client, m: ServerMsg) {
    this.sendRaw(c, JSON.stringify(m));
  }
  private sendRaw(c: Client, text: string) {
    if (c.ws.readyState === c.ws.OPEN) c.ws.send(text);
  }
}
