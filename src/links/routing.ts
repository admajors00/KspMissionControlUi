/**
 * Who answers each key and command. Pure functions of the current link state, kept apart from the router
 * that applies them, so the policy can be read and tested on its own.
 *
 * Rules:
 *  - kRPC, when connected, answers every key and command it maps, for the craft this browser follows.
 *  - Telemachus answers the rest, but it only ever sees KSP's active craft: while this browser follows a
 *    different craft, craft-specific keys kRPC can't provide stay blank rather than show the wrong craft,
 *    and such commands are refused.
 *  - Game-wide keys and commands (time, API catalogue, saves, map view) are the same for every craft.
 */
export type Route = "krpc" | "telemachus" | "none";

export interface RouteContext {
  krpcOpen: boolean;
  krpcProvides: (keyOrCommand: string) => boolean;
  /** The followed craft is KSP's active one (or kRPC isn't in use, so there is only the active craft). */
  followsActive: boolean;
}

const GLOBAL_KEY = /^(a|t|b|m)\./;
const GLOBAL_COMMAND = /^(a|t|m)\./;

export function isGlobalKey(key: string): boolean {
  return GLOBAL_KEY.test(key);
}

export function routeKey(key: string, ctx: RouteContext): Route {
  if (ctx.krpcOpen && ctx.krpcProvides(key)) return "krpc";
  if (isGlobalKey(key) || !ctx.krpcOpen || ctx.followsActive) return "telemachus";
  return "none";
}

export type CommandRoute = { to: "krpc" | "telemachus" } | { to: "reject"; reason: string };

export const NOT_FOR_OTHER_CRAFT = "NOT AVAILABLE FOR A NON-ACTIVE CRAFT";

export function routeCommand(command: string, ctx: RouteContext & { krpcActiveOnly: (c: string) => boolean }): CommandRoute {
  if (ctx.krpcOpen && ctx.krpcProvides(command)) {
    if (ctx.krpcActiveOnly(command) && !ctx.followsActive) {
      return { to: "reject", reason: "ONLY THE ACTIVE CRAFT CAN DO THIS IN KSP — MAKE IT ACTIVE FIRST" };
    }
    return { to: "krpc" };
  }
  if (GLOBAL_COMMAND.test(command) || !ctx.krpcOpen || ctx.followsActive) return { to: "telemachus" };
  return { to: "reject", reason: NOT_FOR_OTHER_CRAFT };
}
