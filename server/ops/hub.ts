import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";
import { type ClientMsg, OPS_PATH, type ServerMsg, type SimSupState } from "../../src/ops/protocol";
import { BOARDS, type Role, type RoleDef, type SwitchboardKind, sanitizeRoles } from "../../src/ops/roles";
import { isLocalAddress, readConfig, writeConfigSections } from "../config/file";
import { FaultEngine } from "../fault/engine";
import { KrpcGame } from "../fault/krpcGame";
import { type ScenarioRegistry, defaultScenarios } from "../fault/registry";
import type { GameActions } from "../fault/types";
import { Mission } from "./mission";

interface Client {
  id: string;
  ws: WebSocket;
  /** On the game PC: may edit roles. */
  local: boolean;
}

const isRole = (r: unknown): r is Role => typeof r === "string" && r.length > 0 && r.length <= 24;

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
 */
export class OpsHub {
  readonly mission: Mission;
  readonly engine: FaultEngine;
  private readonly saveRoles: (roles: RoleDef[]) => void;
  private readonly wss = new WebSocketServer({ noServer: true });
  private readonly clients = new Map<string, Client>();
  private seq = 0;
  private game: (GameActions & { close?: () => Promise<void> }) | null = null;
  private craft: { id: string; name: string }[] = [];
  private pending: ReturnType<typeof setTimeout> | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];

  constructor(
    private readonly registry: ScenarioRegistry = defaultScenarios(),
    private readonly connectGame: (address: string, port: number) => Promise<GameActions & { closed?: Promise<Error>; close?: () => Promise<void> }> = KrpcGame.connect,
    opts: HubOptions = {},
  ) {
    this.mission = new Mission(Date.now, opts.roles ?? sanitizeRoles(readConfig().roles));
    this.saveRoles = opts.saveRoles ?? ((roles) => writeConfigSections({ roles }));
    this.engine = new FaultEngine(
      registry,
      () => this.game,
      (e) => {
        this.mission.event(e);
        this.changed();
      },
      () => this.changed(),
    );
    this.wss.on("connection", (ws: WebSocket, req: IncomingMessage) => this.onConnection(ws, isLocalAddress(req.socket.remoteAddress)));
    this.timers.push(setInterval(() => void this.engine.tick(), 1000));
    this.timers.push(setInterval(() => void this.refreshCraft(), 5000));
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
    void this.game?.close?.();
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

  private role(c: Client): Role | undefined {
    return this.mission.roster.get(c.id)?.role;
  }

  private async onMessage(c: Client, m: ClientMsg) {
    const me = this.mission.roster.get(c.id);
    if (m.t === "join") {
      if (!isRole(m.role)) return;
      this.mission.join(c.id, String(m.name ?? ""), m.role);
      return this.changed();
    }
    if (m.t === "roles.set") {
      if (!c.local) return this.send(c, { t: "error", text: "roles can only be edited on the game PC" });
      this.mission.setRoles(m.roles, me?.name);
      try {
        this.saveRoles(this.mission.roles);
      } catch (e) {
        this.send(c, { t: "error", text: `roles applied, but not saved to the config file: ${(e as Error).message}` });
      }
      return this.changed();
    }
    if (!me) return this.send(c, { t: "error", text: "join first" });
    switch (m.t) {
      case "role":
        if (isRole(m.role)) this.mission.setRole(c.id, m.role);
        break;
      case "report":
        this.mission.event({ kind: "report", role: me.role, name: me.name, craft: m.craft, text: String(m.text).slice(0, 300) });
        this.engine.noteReport();
        break;
      case "action": {
        const board = BOARDS.includes(m.system as SwitchboardKind) ? (m.system as SwitchboardKind) : undefined;
        this.mission.event({ kind: "action", role: me.role, name: me.name, craft: m.craft, text: String(m.text).slice(0, 300) });
        this.engine.noteAction(m.craft, board, m.part);
        break;
      }
      case "poll.open":
        if (!this.mission.canLead(c.id)) return this.send(c, { t: "error", text: "only a lead role (FLIGHT) can call a poll" });
        this.mission.openPoll(c.id, String(m.question ?? ""));
        break;
      case "poll.answer":
        if (["GO", "NO-GO", "STANDBY"].includes(m.answer)) this.mission.answer(c.id, m.pollId, m.answer);
        break;
      case "poll.close":
        if (!this.mission.canLead(c.id)) return this.send(c, { t: "error", text: "only a lead role (FLIGHT) can close the poll" });
        this.mission.closePoll(c.id);
        break;
      case "rules.set":
        if (!this.mission.canLead(c.id)) return this.send(c, { t: "error", text: "only a lead role (FLIGHT) can change flight rules" });
        if (Array.isArray(m.rules)) this.mission.setRules(c.id, m.rules.map(String));
        break;
      case "mission.start":
        if (this.mission.canLead(c.id)) this.mission.start(c.id);
        break;
      case "mission.reset":
        if (this.mission.canLead(c.id)) this.mission.reset(c.id);
        break;
      case "difficulty":
        if (this.mission.perms(c.id).simsup || this.mission.canLead(c.id)) {
          this.mission.difficulty = m.value === "hard" ? "hard" : "easy";
          this.mission.event({ kind: "system", role: me.role, name: me.name, text: `Difficulty: ${this.mission.difficulty.toUpperCase()}` });
        }
        break;
      default:
        if (!m.t.startsWith("sim.")) return;
        if (!this.mission.perms(c.id).simsup) return this.send(c, { t: "error", text: "SimSup only" });
        await this.onSimSup(c, m);
    }
    this.changed();
  }

  private async onSimSup(c: Client, m: ClientMsg) {
    switch (m.t) {
      case "sim.connect": {
        const address = String(m.address || "localhost");
        const port = Number(m.port) || 50001;
        await this.game?.close?.().catch(() => {});
        this.game = null;
        this.mission.engine = { state: "connecting", address: `${address}:${port}` };
        this.changed();
        try {
          const g = await this.connectGame(address, port);
          this.game = g;
          this.mission.engine = { state: "ready", address: `${address}:${port}` };
          void g.closed?.then((e) => {
            if (this.game !== g) return;
            this.game = null;
            this.mission.engine = { state: "error", address: `${address}:${port}`, message: `kRPC connection lost: ${e.message}` };
            this.changed();
          });
          await this.refreshCraft();
        } catch (e) {
          this.mission.engine = { state: "error", address: `${address}:${port}`, message: (e as Error).message };
        }
        return;
      }
      case "sim.arm":
        this.engine.arm(m.spec);
        void this.engine.tick();
        return;
      case "sim.cancel":
        return this.engine.cancel(m.faultId);
      case "sim.clear":
        return this.engine.clear(m.faultId);
      case "sim.cascade":
        return this.engine.setCascade(!!m.on);
      case "sim.publish":
        this.mission.debriefPublished = !!m.on;
        this.mission.event({ kind: "system", role: this.role(c), text: m.on ? "DEBRIEF PUBLISHED: fault timeline visible to all" : "Debrief hidden again" });
        return;
      case "sim.parts":
        if (!this.game) return this.send(c, { t: "error", text: "fault engine not connected to kRPC" });
      {
        const parts = await this.game.parts(m.craftId);
        const candidates = Object.fromEntries(this.registry.list().map((s) => [s.info.id, s.candidates(parts, "part").map((p) => p.id)]));
        return this.send(c, { t: "sim.parts", craftId: m.craftId, parts, candidates });
      }
    }
  }

  private async refreshCraft() {
    if (!this.game) return;
    try {
      const list = await this.game.craftList();
      if (JSON.stringify(list) !== JSON.stringify(this.craft)) {
        this.craft = list;
        this.changed();
      }
    } catch {
      /* connection trouble shows up through `closed` */
    }
  }

  simSupState(): SimSupState {
    return {
      scenarios: this.registry.list().map((s) => s.info),
      faults: this.engine.views(),
      craft: this.craft,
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
