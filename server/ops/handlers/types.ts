import type { ClientMsg, Member, ServerMsg } from "../../../shared/ops/protocol";
import type { Role, RoleDef } from "../../../shared/ops/roles";
import type { FaultEngine } from "../../fault/engine";
import type { ScenarioRegistry } from "../../fault/registry";
import type { GameConnection } from "../GameConnection";
import type { Mission } from "../mission";

/** What a handler may use. The hub itself (sockets, broadcasting) stays out of reach. */
export interface HubContext {
  readonly mission: Mission;
  readonly engine: FaultEngine;
  readonly connection: GameConnection;
  readonly scenarios: ScenarioRegistry;
  saveRoles(roles: RoleDef[]): void;
}

/** The browser a message came from. */
export interface Sender {
  id: string;
  /** On the game PC: may edit roles. */
  local: boolean;
  /** Its roster entry, once it has joined. */
  me: Member | undefined;
  reply(m: ServerMsg): void;
}

/** A sender that has joined: what every handler gets unless it is marked `anyone`. */
export type JoinedSender = Sender & { me: Member };

/**
 * Who may send a message, and what they are told when they may not (undefined: ignore it silently).
 * Being on the roster is the default requirement; `anyone` lifts it.
 */
export interface Guard {
  allows(ctx: HubContext, from: Sender): boolean;
  refusal?: string;
}

type MsgOf<T extends ClientMsg["t"]> = Extract<ClientMsg, { t: T }>;

export type Handler<T extends ClientMsg["t"]> =
  | { anyone: true; guard?: Guard; handle(ctx: HubContext, from: Sender, msg: MsgOf<T>): void | Promise<void> }
  | { anyone?: false; guard?: Guard; handle(ctx: HubContext, from: JoinedSender, msg: MsgOf<T>): void | Promise<void> };

export type HandlerTable<T extends ClientMsg["t"] = ClientMsg["t"]> = { [K in T]: Handler<K> };

export const lead = (refusal?: string): Guard => ({ allows: (ctx, from) => ctx.mission.canLead(from.id), refusal });
export const simsup: Guard = { allows: (ctx, from) => ctx.mission.perms(from.id).simsup, refusal: "SimSup only" };
export const gamePc = (refusal: string): Guard => ({ allows: (_ctx, from) => from.local, refusal });
/** Any one of these is enough. */
export const anyOf = (...guards: Guard[]): Guard => ({ allows: (ctx, from) => guards.some((g) => g.allows(ctx, from)) });

export const isRole = (r: unknown): r is Role => typeof r === "string" && r.length > 0 && r.length <= 24;
