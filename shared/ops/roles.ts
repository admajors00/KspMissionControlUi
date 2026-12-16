/**
 * Mission roles and what each may do. The table is data: it ships in config/default-ui.json, the ops hub owns the
 * live copy (edited only from the game PC) and every browser reads it from the hub. Shared by browser and server.
 */

export type SwitchboardKind = "power" | "propellant" | "comms" | "life";
export const BOARDS: SwitchboardKind[] = ["power", "propellant", "comms", "life"];
export const BOARD_TITLES: Record<SwitchboardKind, string> = {
  power: "POWER SWITCHBOARD",
  propellant: "PROPELLANT SWITCHBOARD",
  comms: "COMMS SWITCHBOARD",
  life: "LIFE SUPPORT (KERBALISM)",
};

/** A role id. Ids never change once made (members, polls and switches refer to them); names can. */
export type Role = string;

export interface RolePerms {
  /** May send commands to the craft (buttons, switches, throttle, keyboard flying and driving). */
  command: boolean;
  /** Calls polls, edits flight rules, starts and resets the mission. With nobody holding it, any voting role may. */
  lead: boolean;
  /** Answers Go/No-Go polls. */
  vote: boolean;
  /** Runs the fault engine and sees fault details (SimSup). */
  simsup: boolean;
  /** Left off the roster everyone else sees. */
  hidden: boolean;
  /** Switchboards this role works. With nobody holding a board, any commanding role may work it. */
  boards: SwitchboardKind[];
  /** Sees every tab, including tabs open only to other roles (single player). */
  allTabs: boolean;
}

export interface RoleDef {
  id: Role;
  name: string;
  description: string;
  perms: RolePerms;
}

/** The fallback role: everyone who hasn't picked one. It can be renamed and re-permitted, not deleted. */
export const OBSERVER = "OBSERVER";

const p = (over: Partial<RolePerms>): RolePerms => ({ command: true, lead: false, vote: true, simsup: false, hidden: false, boards: [], allTabs: false, ...over });

/** The factory role for playing alone: every permission, every switchboard, every tab. */
export const SINGLE_PLAYER = "SINGLE-PLAYER";

export const DEFAULT_ROLES: RoleDef[] = [
  { id: "FLIGHT", name: "FLIGHT", description: "Flight director: runs the mission, calls polls, decides", perms: p({ lead: true }) },
  { id: "CAPCOM", name: "CAPCOM", description: "The only voice to the pilot", perms: p({}) },
  { id: "BOOSTER", name: "BOOSTER", description: "Staging, throttle, engines and propellant", perms: p({ boards: ["propellant"] }) },
  { id: "GUIDO", name: "GUIDO", description: "Attitude, SAS, flying inputs", perms: p({}) },
  { id: "FIDO", name: "FIDO", description: "Trajectory and burn planning", perms: p({}) },
  { id: "RETRO", name: "RETRO", description: "Deorbit, landing site, abort options", perms: p({}) },
  { id: "EECOM", name: "EECOM", description: "Power, thermal and life support", perms: p({ boards: ["power", "life"] }) },
  { id: "INCO", name: "INCO", description: "Antennas, signal and data", perms: p({ boards: ["comms"] }) },
  { id: "SURGEON", name: "SURGEON", description: "Crew health (Kerbalism)", perms: p({ boards: ["life"] }) },
  { id: "PAYLOAD", name: "PAYLOAD", description: "Experiments and payloads", perms: p({}) },
  { id: "SIMSUP", name: "SIMSUP", description: "Simulation supervisor: creates failures (hidden)", perms: p({ command: false, vote: false, simsup: true, hidden: true }) },
  {
    id: SINGLE_PLAYER,
    name: "SINGLE PLAYER",
    description: "Playing alone: every tab, every switchboard, every permission",
    perms: p({ lead: true, simsup: true, boards: [...BOARDS], allTabs: true }),
  },
  { id: OBSERVER, name: "OBSERVER", description: "Watching", perms: p({ command: false, vote: false }) },
];

const NONE: RolePerms = { command: false, lead: false, vote: false, simsup: false, hidden: false, boards: [], allTabs: false };

export function findRole(roles: RoleDef[], id: Role | undefined): RoleDef | undefined {
  return id === undefined ? undefined : roles.find((r) => r.id === id);
}

/** Permissions of a role; an unknown or missing role has none. */
export function permsOf(roles: RoleDef[], id: Role | undefined): RolePerms {
  return findRole(roles, id)?.perms ?? NONE;
}

/**
 * Whether a role sees a tab. A tab with no roles is open to everyone; otherwise to its roles and to any role with
 * allTabs. With no role (no hub, or not joined) only open tabs show.
 */
export function canSeeTab(roles: RoleDef[], role: Role | undefined, tabRoles: Role[] | undefined): boolean {
  if (!tabRoles?.length) return true;
  if (role === undefined) return false;
  return tabRoles.includes(role) || permsOf(roles, role).allTabs;
}

export function roleName(roles: RoleDef[], id: Role | undefined): string {
  return findRole(roles, id)?.name ?? id ?? "";
}

/** Lead (polls, rules, mission start): a lead role, or, with no lead role on the roster, any voting role. */
export function canLead(roles: RoleDef[], role: Role | undefined, roster: { role: Role }[]): boolean {
  if (!role) return false;
  const me = permsOf(roles, role);
  if (me.lead) return true;
  return me.vote && !roster.some((m) => permsOf(roles, m.role).lead);
}

/**
 * Work a switchboard: a role that holds the board, or, with nobody holding it on the roster, any commanding role
 * that isn't SimSup. With no ops hub (nobody joined) everyone may.
 */
export function canWorkBoard(roles: RoleDef[], kind: SwitchboardKind, role: Role | undefined, roster: { role: Role }[] | undefined): boolean {
  if (!roster || !role) return true;
  const me = permsOf(roles, role);
  if (me.boards.includes(kind)) return true;
  return me.command && !me.simsup && !roster.some((m) => permsOf(roles, m.role).boards.includes(kind));
}

export function boardOwners(roles: RoleDef[], kind: SwitchboardKind): string[] {
  return roles.filter((r) => r.perms.boards.includes(kind)).map((r) => r.name);
}

/** A role id made from a name: upper case letters, digits and dashes, unique among `taken`. */
export function roleIdFrom(name: string, taken: Role[]): Role {
  const base = name.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 16) || "ROLE";
  let id = base;
  for (let i = 2; taken.includes(id); i++) id = `${base}-${i}`;
  return id;
}

/** Validate a role table from a file or a client. Always returns a usable table that includes OBSERVER. */
export function sanitizeRoles(raw: unknown): RoleDef[] {
  if (!Array.isArray(raw)) return DEFAULT_ROLES.map((r) => ({ ...r, perms: { ...r.perms, boards: [...r.perms.boards] } }));
  const out: RoleDef[] = [];
  const seen = new Set<string>();
  for (const r of raw.slice(0, 40)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const id = typeof o.id === "string" ? o.id.trim().slice(0, 24) : "";
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const pr = (o.perms ?? {}) as Record<string, unknown>;
    out.push({
      id,
      name: (typeof o.name === "string" && o.name.trim() ? o.name : id).trim().slice(0, 24),
      description: typeof o.description === "string" ? o.description.slice(0, 120) : "",
      perms: {
        command: pr.command !== false,
        lead: pr.lead === true,
        vote: pr.vote !== false,
        simsup: pr.simsup === true,
        hidden: pr.hidden === true,
        boards: Array.isArray(pr.boards) ? BOARDS.filter((b) => (pr.boards as unknown[]).includes(b)) : [],
        allTabs: pr.allTabs === true,
      },
    });
  }
  if (!seen.has(OBSERVER)) out.push({ ...DEFAULT_ROLES.find((r) => r.id === OBSERVER)!, perms: { ...NONE } });
  return out;
}
