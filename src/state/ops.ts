import { create } from "zustand";
import { K } from "../api/keys";
import {
  type ArmSpec,
  type ClientMsg,
  type Difficulty,
  type Member,
  OPS_PATH,
  type PollAnswer,
  type PublicState,
  type ServerMsg,
  type SimSupState,
} from "../../shared/ops/protocol";
import { type Role, type RoleDef, type RolePerms, type SwitchboardKind, canWorkBoard, permsOf } from "../../shared/ops/roles";
import { DEFAULT_CONFIG } from "../config/defaults";
import { useRoleGate } from "./permission";
import { setArmed, useManual } from "./manual";
import type { PartInfo } from "../../shared/parts/types";
import { partLabel } from "../../shared/parts/types";
import { onPartAction } from "./parts";
import { useMC } from "./store";

/**
 * This browser's link to the mission operations hub (`/__ops` on the dev or preview server): who's on which
 * console, polls, flight rules, the mission log and, for SIMSUP, the fault engine. With no hub (the
 * Telemachus-served packaged build) everything still works solo: no roles, EASY difficulty.
 */

const LS_ME = "mc.ops.me";

interface OpsState {
  connected: boolean;
  /** This browser's client id on the hub. */
  id: string | null;
  /** This browser runs on the game PC (the hub says so): it may edit roles and save the default layout. */
  local: boolean;
  /** Saved identity: rejoins with it after a reconnect. */
  identity: { name: string; role: Role } | null;
  pub: PublicState | null;
  sim: SimSupState | null;
  simParts: Record<string, { parts: PartInfo[]; candidates: Record<string, string[]> }>;
  lastError: string | null;
}

function loadIdentity(): OpsState["identity"] {
  try {
    const v = JSON.parse(localStorage.getItem(LS_ME) ?? "null");
    if (v && typeof v.name === "string" && typeof v.role === "string") return v;
  } catch {
    /* ignore */
  }
  return null;
}

export const useOps = create<OpsState>(() => ({
  connected: false,
  id: null,
  local: false,
  identity: typeof localStorage !== "undefined" ? loadIdentity() : null,
  pub: null,
  sim: null,
  simParts: {},
  lastError: null,
}));

let ws: WebSocket | null = null;
let retry = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let started = false;

function opsUrl(): string | null {
  if (typeof location === "undefined" || !/^https?:$/.test(location.protocol)) return null;
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${OPS_PATH}`;
}

function sendMsg(m: ClientMsg) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
}

function open() {
  const url = opsUrl();
  if (!url) return;
  const sock = new WebSocket(url);
  ws = sock;
  sock.onopen = () => {
    retry = 0;
    useOps.setState({ connected: true, lastError: null });
    const me = useOps.getState().identity;
    if (me) sendMsg({ t: "join", name: me.name, role: me.role });
  };
  sock.onmessage = (ev) => {
    let m: ServerMsg;
    try {
      m = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    switch (m.t) {
      case "hello":
        useOps.setState({ id: m.id, local: !!m.local });
        break;
      case "state":
        useOps.setState({ pub: m.state });
        break;
      case "simsup":
        useOps.setState({ sim: m.state });
        break;
      case "sim.parts":
        useOps.setState((s) => ({ simParts: { ...s.simParts, [m.craftId]: { parts: m.parts, candidates: m.candidates } } }));
        break;
      case "error":
        useOps.setState({ lastError: m.text });
        break;
    }
  };
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    useOps.setState({ connected: false, id: null, sim: null, local: false });
    // No hub here (packaged build) gives up quickly; a dev server that restarted comes back.
    retry++;
    if (retry > 8) return;
    retryTimer = setTimeout(open, Math.min(15000, 1000 * 2 ** Math.min(retry, 4)));
  };
}

/** Keep the command gate (state/permission) in step with this browser's role and the role table. */
function syncGate(st: OpsState) {
  const role = st.pub?.roster.find((m) => m.id === st.id)?.role;
  const command = role === undefined ? true : permsOf(st.pub?.roles ?? DEFAULT_CONFIG.roles, role).command;
  const g = useRoleGate.getState();
  if (g.command !== command || g.role !== (role ?? null)) {
    useRoleGate.setState({ command, role: role ?? null });
    if (!command && useManual.getState().armed) setArmed(false);
  }
}

/** Connect once per page (App calls this). */
export function startOps() {
  if (started) return;
  started = true;
  useOps.subscribe(syncGate);
  open();
  // every switchboard action goes into the mission log (and the debrief)
  onPartAction((text, board, part) => opsAction(text, board, part ? partLabel(part) : undefined));
}

export function stopOpsForTests() {
  if (retryTimer) clearTimeout(retryTimer);
  ws?.close();
  ws = null;
  started = false;
}

// ---------- identity ----------

export function joinOps(name: string, role: Role) {
  const identity = { name: name.trim().slice(0, 24) || "Anonymous", role };
  useOps.setState({ identity });
  try {
    localStorage.setItem(LS_ME, JSON.stringify(identity));
  } catch {
    /* ignore */
  }
  sendMsg({ t: "join", ...identity });
}

export function myMember(): Member | undefined {
  const { pub, id } = useOps.getState();
  return pub?.roster.find((m) => m.id === id);
}

/** Hook: this browser's role (undefined with no hub or before joining). */
export function useMyRole(): Role | undefined {
  return useOps((s) => s.pub?.roster.find((m) => m.id === s.id)?.role);
}

/** Hook: the mission difficulty (EASY without a hub). */
export function useDifficulty(): Difficulty {
  return useOps((s) => s.pub?.difficulty ?? "easy");
}

/** Hook: the live role table (the hub's), or the default config's with no hub. */
export function useRoles(): RoleDef[] {
  return useOps((s) => s.pub?.roles) ?? DEFAULT_CONFIG.roles;
}

/** Hook: this browser's permissions, or null with no role (solo play: no restrictions). */
export function useMyPerms(): RolePerms | null {
  const role = useMyRole();
  const roles = useRoles();
  return role === undefined ? null : permsOf(roles, role);
}

/** Can this browser work a switchboard? Anyone can when roles aren't in use (no hub, or nobody owns it). */
export function canOperate(kind: SwitchboardKind, role: Role | undefined, roster: Member[] | undefined, roles: RoleDef[] = useOps.getState().pub?.roles ?? DEFAULT_CONFIG.roles): boolean {
  return canWorkBoard(roles, kind, role, roster);
}

/** Replace the role table (the hub accepts it only from the game PC). */
export const opsSetRoles = (roles: RoleDef[]) => sendMsg({ t: "roles.set", roles });

// ---------- messages ----------

const craftName = () => useMC.getState().craft.selectionName ?? (typeof useMC.getState().values[K.name] === "string" ? (useMC.getState().values[K.name] as string) : undefined);

export const opsReport = (text: string) => sendMsg({ t: "report", text, craft: craftName() });
export const opsAction = (text: string, system?: SwitchboardKind, part?: string) => sendMsg({ t: "action", text, system, part, craft: craftName() });
export const opsSetRole = (role: Role) => {
  const me = useOps.getState().identity;
  if (me) joinOps(me.name, role);
  sendMsg({ t: "role", role });
};
export const opsPollOpen = (question: string) => sendMsg({ t: "poll.open", question });
export const opsPollAnswer = (pollId: string, answer: PollAnswer) => sendMsg({ t: "poll.answer", pollId, answer });
export const opsPollClose = () => sendMsg({ t: "poll.close" });
export const opsSetRules = (rules: string[]) => sendMsg({ t: "rules.set", rules });
export const opsMissionStart = () => sendMsg({ t: "mission.start" });
export const opsMissionReset = () => sendMsg({ t: "mission.reset" });
export const opsDifficulty = (value: Difficulty) => sendMsg({ t: "difficulty", value });
export const simConnect = (address: string, port: number) => sendMsg({ t: "sim.connect", address, port });
export const simArm = (spec: ArmSpec) => sendMsg({ t: "sim.arm", spec });
export const simCancel = (faultId: string) => sendMsg({ t: "sim.cancel", faultId });
export const simClear = (faultId: string) => sendMsg({ t: "sim.clear", faultId });
export const simParts = (craftId: string) => sendMsg({ t: "sim.parts", craftId });
export const simCascade = (on: boolean) => sendMsg({ t: "sim.cascade", on });
export const simPublish = (on: boolean) => sendMsg({ t: "sim.publish", on });
