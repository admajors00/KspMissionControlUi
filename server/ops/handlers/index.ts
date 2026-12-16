import type { ClientMsg } from "../../../shared/ops/protocol";
import { missionHandlers } from "./mission";
import { rosterHandlers } from "./roster";
import { simsupHandlers } from "./simsup";
import type { Guard, HandlerTable, HubContext, Sender } from "./types";

/** One entry per client message; a message type without one doesn't compile. */
const HANDLERS: HandlerTable = { ...rosterHandlers, ...missionHandlers, ...simsupHandlers };

/**
 * A handler as `dispatch` sees it. The table pairs each type with its own handler and sender; TypeScript can't follow
 * that through a lookup by union, so the checks below stand in for it.
 */
interface AnyHandler {
  anyone?: boolean;
  guard?: Guard;
  handle(ctx: HubContext, from: Sender, msg: ClientMsg): void | Promise<void>;
}

/** Check who may send it, then run it. Messages come off the network, so the type may be anything. */
export async function dispatch(ctx: HubContext, from: Sender, msg: ClientMsg): Promise<void> {
  const h = Object.hasOwn(HANDLERS, msg.t) ? (HANDLERS[msg.t] as AnyHandler) : undefined;
  if (!h?.anyone && !from.me) return from.reply({ t: "error", text: "join first" });
  if (!h) return;
  if (h.guard && !h.guard.allows(ctx, from)) {
    if (h.guard.refusal) from.reply({ t: "error", text: h.guard.refusal });
    return;
  }
  await h.handle(ctx, from, msg);
}
