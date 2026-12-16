/**
 * Who answers each key and command. Pure functions of the links' current state, kept apart from the router
 * that applies them, so the policy can be read and tested on its own.
 *
 * Links are asked in order of preference (kRPC first, Telemachus last). The rules:
 *  - A link that lists what it provides answers those keys and commands while it's connected.
 *  - A link that doesn't (Telemachus) is the fallback for the rest, connected or not.
 *  - A link that only sees KSP's active craft is skipped for craft-specific keys and commands while this browser
 *    follows another craft: those stay blank (or are refused) rather than show or command the wrong craft.
 *  - Game-wide keys and commands (time, API catalogue, saves, map view) are the same for every craft.
 */

/** A link's id, or "none" when nobody can answer. */
export type Route = string;
export const NO_ROUTE = "none";

/** What routing needs to know about one link. */
export interface RouteCandidate {
  id: string;
  open: boolean;
  /** Follows the craft this browser picked, rather than always KSP's active one. */
  anyCraft: boolean;
  /** Absent: answers anything, as the fallback. */
  provides?: (keyOrCommand: string) => boolean;
  /** Commands the game only takes for its active craft, whatever the link. */
  activeOnly?: (command: string) => boolean;
}

const GLOBAL_KEY = /^(a|t|b|m)\./;
const GLOBAL_COMMAND = /^(a|t|m)\./;

export function isGlobalKey(key: string): boolean {
  return GLOBAL_KEY.test(key);
}

/** @param followsActive the followed craft is KSP's active one (always so when no link can follow another). */
function pick(what: string, isGlobal: boolean, links: readonly RouteCandidate[], followsActive: boolean): RouteCandidate | undefined {
  return links.find((l) => {
    if (l.provides && !(l.open && l.provides(what))) return false;
    return l.anyCraft || followsActive || isGlobal;
  });
}

export function routeKey(key: string, links: readonly RouteCandidate[], followsActive: boolean): Route {
  return pick(key, isGlobalKey(key), links, followsActive)?.id ?? NO_ROUTE;
}

export type CommandRoute = { to: string } | { reject: string };

export const NOT_FOR_OTHER_CRAFT = "NOT AVAILABLE FOR A NON-ACTIVE CRAFT";
export const ACTIVE_CRAFT_ONLY = "ONLY THE ACTIVE CRAFT CAN DO THIS IN KSP — MAKE IT ACTIVE FIRST";

export function routeCommand(command: string, links: readonly RouteCandidate[], followsActive: boolean): CommandRoute {
  const link = pick(command, GLOBAL_COMMAND.test(command), links, followsActive);
  if (!link) return { reject: followsActive ? "NO LINK" : NOT_FOR_OTHER_CRAFT };
  if (!followsActive && link.activeOnly?.(command)) return { reject: ACTIVE_CRAFT_ONLY };
  return { to: link.id };
}
