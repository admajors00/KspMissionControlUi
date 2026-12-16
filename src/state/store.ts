import { useEffect } from "react";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { SIGNAL_TEXT, TelemetryValue, asNumber } from "../api/protocol";
import { type Hub, type KrpcSettings, createHub, loadKrpcSettings, saveKrpcSettings } from "../links/hub";
import type { CommandSink, CraftDirectory, LinkState, TargetInfo, TelemetrySource, TelemetryValues } from "../links/types";
import { K } from "../api/keys";
import { Ring, chartClock } from "./ring";
import { roleMayCommand, useRoleGate } from "./permission";

const LS_HOST = "mc.hostPort";
const LS_RATE = "mc.rate";

export interface LogEntry {
  id: number;
  at: number; // wall clock ms
  met?: number; // mission elapsed time, s
  dir: "up" | "down" | "sys";
  text: string;
  status?: "pending" | "ack" | "nak";
  detail?: string;
}

/** This browser's craft, as the kRPC link sees it. */
export interface CraftView {
  /** null = follow KSP's active craft. */
  selection: string | null;
  selectionName: string | null;
  resolvedId: string | null;
  activeId: string | null;
  followsActive: boolean;
  lost: boolean;
}

interface MCState {
  hostPort: string;
  /** Telemachus link. */
  link: LinkState;
  krpc: KrpcSettings;
  krpcLink: LinkState;
  krpcError: string | null;
  craft: CraftView;
  rate: number;
  values: Record<string, TelemetryValue>;
  unknown: string[];
  errors: Record<string, string>;
  lastPushAt: number;
  log: LogEntry[];
  /** Bumped on every (re)connect so hooks re-subscribe on the new client. */
  gen: number;
}

/**
 * True when Telemachus itself serves this page (the packaged build installed under
 * GameData/Telemachus/Plugins/PluginData/Telemachus/mission-control/). Then KSP is wherever the page came from.
 */
export const servedByTelemachus = typeof location !== "undefined" && location.pathname.startsWith("/telemachus/");

/**
 * Where Telemachus is when nothing is saved yet. Served by Telemachus (or over https): this page's own host. Opened from
 * another computer (http://<the game PC>:5173): the game runs on the machine that served this page, so use its address.
 * Otherwise localhost. kRPC and JRTI default to the same host as Telemachus.
 */
function defaultHostPort(): string {
  if (typeof location === "undefined") return "localhost:8085";
  if (servedByTelemachus || location.protocol === "https:") return location.host;
  const h = location.hostname;
  const local = !h || h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1";
  return local ? "localhost:8085" : `${h.includes(":") && !h.startsWith("[") ? `[${h}]` : h}:8085`;
}

export const useMC = create<MCState>(() => ({
  hostPort:
    (typeof localStorage !== "undefined" && localStorage.getItem(LS_HOST)) ||
    defaultHostPort(),
  link: "idle",
  krpc: typeof localStorage !== "undefined" ? loadKrpcSettings() : { enabled: false, address: "", port: 50001 },
  krpcLink: "idle",
  krpcError: null,
  craft: { selection: null, selectionName: null, resolvedId: null, activeId: null, followsActive: true, lost: false },
  rate: Number((typeof localStorage !== "undefined" && localStorage.getItem(LS_RATE)) || 250),
  values: {},
  unknown: [],
  errors: {},
  lastPushAt: 0,
  log: [],
  gen: 0,
}));

/** Per-key history for plotable numeric values, outside React state for speed. */
export const history = new Map<string, Ring>();
const charted = new Set<string>();
export function trackHistory(key: string) {
  charted.add(key);
  if (!history.has(key)) history.set(key, new Ring());
}
/** Last game UT seen; a backwards jump means revert/quickload, which starts a new chart timeline. */
let lastUT: number | undefined;

let hub: Hub | null = null;
let unsubs: (() => void)[] = [];
let logId = 0;

/** Keys the shell always wants, regardless of the open station. */
const CORE_KEYS = [K.paused, K.ut, K.missionTime, K.name, K.body, K.situation, K.version, K.mods, K.isPaused, K.warpRate];

/** Plotable keys recorded from connect, so charts show history when a station opens. */
const CORE_CHARTS = [K.altitude, K.surfaceSpeed, K.geeForce, K.throttle, K.dynPressure, K.hottestPartTemp];

/** Telemetry and commands for the rest of the app: the router, behind its interfaces. */
export function getClient(): (TelemetrySource & CommandSink) | null {
  return hub?.router ?? null;
}

/** The links themselves, for diagnostics. */
export function getHub(): Hub | null {
  return hub;
}

/** What the active craft can target now (kRPC: craft and bodies; Telemachus alone: bodies). Empty with no link. */
export function listTargets(): Promise<TargetInfo[]> {
  return hub ? hub.targets.listTargets().catch(() => []) : Promise.resolve([]);
}

/** Set KSP's target. A command like any other: the role must be allowed to command, and it goes in the log. */
export async function setTarget(t: TargetInfo): Promise<boolean> {
  const id = addLog("up", `TARGET ${t.name}`, { status: "pending" });
  if (!roleMayCommand()) {
    patchLog(id, { status: "nak", detail: `ROLE ${useRoleGate.getState().role ?? ""} MAY NOT COMMAND`.replace("  ", " ") });
    return false;
  }
  if (!hub) {
    patchLog(id, { status: "nak", detail: "NO LINK" });
    return false;
  }
  try {
    await hub.targets.setTarget(t.id);
    patchLog(id, { status: "ack", detail: "SET" });
    return true;
  } catch (e) {
    patchLog(id, { status: "nak", detail: (e as Error).message.toUpperCase() });
    return false;
  }
}

/** Craft listing and selection, when kRPC is in use. */
export function getCraftDirectory(): CraftDirectory | null {
  return hub?.krpc ?? null;
}

export function connect(hostPort?: string, krpc?: KrpcSettings) {
  const hp = hostPort ?? useMC.getState().hostPort;
  const kc = krpc ?? useMC.getState().krpc;
  disconnect();
  localStorage.setItem(LS_HOST, hp);
  saveKrpcSettings(kc);
  useMC.setState((s) => ({ hostPort: hp, krpc: kc, values: {}, unknown: [], errors: {}, gen: s.gen + 1, krpcLink: "idle", krpcError: null }));
  clearHistory();

  for (const k of CORE_CHARTS) trackHistory(k);
  const h = createHub(hp, useMC.getState().rate, kc);
  hub = h;
  unsubs.push(
    h.telemachus.onState((s) => {
      useMC.setState({ link: s });
      addLog("sys", `TELEMACHUS ${s.toUpperCase()} — ${h.telemachus.url}`);
    }),
    h.telemachus.onDiagnostics((d) =>
      useMC.setState((s) => ({
        unknown: d.unknown.length || s.unknown.length ? d.unknown : s.unknown,
        errors: Object.keys(d.errors).length || Object.keys(s.errors).length ? d.errors : s.errors,
      })),
    ),
    h.router.onValues(onValues),
    h.router.subscribe([...CORE_KEYS, ...CORE_CHARTS]),
  );
  const k = h.krpc;
  if (k) {
    unsubs.push(
      k.onState((s) => {
        useMC.setState({ krpcLink: s, krpcError: k.lastError });
        addLog("sys", `KRPC ${s.toUpperCase()}${s !== "open" && k.lastError ? ` — ${k.lastError}` : ""}`);
      }),
      k.onCraftChange(() => {
        const prev = useMC.getState().craft.resolvedId;
        const view: CraftView = {
          selection: k.getSelection(),
          selectionName: k.getSelectionName(),
          resolvedId: k.getResolvedCraftId(),
          activeId: k.getActiveCraftId(),
          followsActive: k.followsActive(),
          lost: k.isSelectionLost(),
        };
        useMC.setState({ craft: view });
        // A different craft: its history isn't this one's.
        if (view.resolvedId !== prev) clearHistory();
      }),
    );
  }
  h.connect();
}

export function disconnect() {
  for (const u of unsubs) u();
  unsubs = [];
  hub?.disconnect();
  hub = null;
}

export function setRate(ms: number) {
  useMC.setState({ rate: ms });
  localStorage.setItem(LS_RATE, String(ms));
  hub?.setRate(ms);
  addLog("up", `RATE ${ms} MS`);
}

function clearHistory() {
  for (const r of history.values()) r.clear();
  lastUT = undefined;
}

function onValues(rest: TelemetryValues) {
  const now = Date.now();
  const ut = asNumber(rest[K.ut]);
  if (ut !== undefined) {
    if (lastUT !== undefined && ut < lastUT - 1) clearHistory();
    lastUT = ut;
  }
  const t = chartClock();
  for (const k of charted) {
    const v = asNumber(rest[k]);
    if (v !== undefined && Number.isFinite(v)) history.get(k)!.push(t, v);
  }
  useMC.setState((s) => ({ values: { ...s.values, ...rest }, lastPushAt: now }));
}

export function addLog(dir: LogEntry["dir"], text: string, extra: Partial<LogEntry> = {}): number {
  const id = ++logId;
  const met = asNumber(useMC.getState().values[K.missionTime]);
  useMC.setState((s) => ({ log: [...s.log.slice(-199), { id, at: Date.now(), met, dir, text, ...extra }] }));
  return id;
}

function patchLog(id: number, patch: Partial<LogEntry>) {
  useMC.setState((s) => ({ log: s.log.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
}

/**
 * Uplink a command. f.* and mj.* actions answer with a p.paused-style status code (0 = OK);
 * other actions answer false/null, which we treat as acknowledged.
 */
export async function send(command: string): Promise<boolean> {
  const id = addLog("up", command, { status: "pending" });
  if (!roleMayCommand()) {
    patchLog(id, { status: "nak", detail: `ROLE ${useRoleGate.getState().role ?? ""} MAY NOT COMMAND`.replace("  ", " ") });
    return false;
  }
  const router = hub?.router;
  if (!router) {
    patchLog(id, { status: "nak", detail: "NO LINK" });
    return false;
  }
  const r = await router.run(command);
  if (r.error) {
    patchLog(id, { status: "nak", detail: r.error });
    return false;
  }
  const code = typeof r.value === "number" && /^(f|mj)\./.test(command) ? r.value : 0;
  if (code !== 0) {
    const why = command.startsWith("mj.") && code === 5 ? "MECHJEB NOT INSTALLED" : SIGNAL_TEXT[code] ?? `CODE ${code}`;
    patchLog(id, { status: "nak", detail: why });
    return false;
  }
  patchLog(id, { status: "ack", detail: r.value === undefined ? "SENT" : `RET ${JSON.stringify(r.value)}` });
  return true;
}

// ---------- React hooks ----------

/** Subscribe to keys for the lifetime of the component and return their latest values. */
export function useTelemetry<T extends readonly string[]>(keys: T, opts: { chart?: boolean } = {}) {
  const sig = keys.join("|");
  const gen = useMC((s) => s.gen);
  useEffect(() => {
    if (opts.chart) for (const k of keys) trackHistory(k);
    return hub?.router.subscribe(keys);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, gen]);
  return useMC(useShallow((s) => keys.map((k) => s.values[k]))) as TelemetryValue[];
}

/** Shorthand for one numeric value. */
export function useNum(key: string, opts: { chart?: boolean } = {}): number | undefined {
  return asNumber(useTelemetry([key], opts)[0]);
}

export function useSignal(): { code: number; linkOk: boolean; canCommand: boolean } {
  const link = useMC((s) => s.link);
  const krpcLink = useMC((s) => s.krpcLink);
  const raw = useMC((s) => s.values[K.paused]);
  const code = asNumber(raw) ?? 5;
  const linkOk = link === "open" || krpcLink === "open";
  const roleOk = useRoleGate((s) => s.command);
  return { code, linkOk, canCommand: linkOk && code === 0 && roleOk };
}
