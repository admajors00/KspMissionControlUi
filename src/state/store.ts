import { useEffect } from "react";
import { create } from "zustand";
import { useShallow } from "zustand/react/shallow";
import { LinkState, TelemachusClient, endpoints } from "../api/TelemachusClient";
import { ClientMessage, SIGNAL_TEXT, ServerPush, TelemetryValue, asNumber } from "../api/protocol";
import { K } from "../api/keys";
import { Ring, chartClock } from "./ring";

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

interface MCState {
  hostPort: string;
  link: LinkState;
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

export const useMC = create<MCState>(() => ({
  hostPort:
    (typeof localStorage !== "undefined" && localStorage.getItem(LS_HOST)) ||
    (typeof location !== "undefined" && (servedByTelemachus || location.protocol === "https:") ? location.host : "localhost:8085"),
  link: "idle",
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

let client: TelemachusClient | null = null;
let unsubs: (() => void)[] = [];
let logId = 0;

/** Keys the shell always wants, regardless of the open station. */
const CORE_KEYS = [K.paused, K.ut, K.missionTime, K.name, K.body, K.situation, K.version, K.mods, K.isPaused, K.warpRate];

/** Plotable keys recorded from connect, so charts show history when a station opens. */
const CORE_CHARTS = [K.altitude, K.surfaceSpeed, K.geeForce, K.throttle, K.dynPressure, K.hottestPartTemp];

export function getClient(): TelemachusClient | null {
  return client;
}

export function connect(hostPort?: string) {
  const hp = hostPort ?? useMC.getState().hostPort;
  disconnect();
  localStorage.setItem(LS_HOST, hp);
  useMC.setState((s) => ({ hostPort: hp, values: {}, unknown: [], errors: {}, gen: s.gen + 1 }));
  for (const r of history.values()) r.clear();
  lastUT = undefined;

  for (const k of CORE_CHARTS) trackHistory(k);
  const c = new TelemachusClient({ url: endpoints(hp).ws, rate: useMC.getState().rate });
  client = c;
  unsubs.push(
    c.onState((s) => {
      useMC.setState({ link: s });
      addLog("sys", `LINK ${s.toUpperCase()} — ${c.url}`);
    }),
    c.onPush(onPush),
    c.onSent(onSent),
    c.subscribe([...CORE_KEYS, ...CORE_CHARTS]),
  );
  c.connect();
}

export function disconnect() {
  for (const u of unsubs) u();
  unsubs = [];
  client?.disconnect();
  client = null;
}

export function setRate(ms: number) {
  useMC.setState({ rate: ms });
  localStorage.setItem(LS_RATE, String(ms));
  client?.setRate(ms);
}

function onSent(m: ClientMessage) {
  if (m.rate !== undefined && !m["+"] && !m.run) addLog("up", `RATE ${m.rate} MS`);
}

function onPush(p: ServerPush) {
  const { unknown, errors, ...rest } = p;
  const now = Date.now();
  const ut = asNumber(rest[K.ut] as TelemetryValue);
  if (ut !== undefined) {
    if (lastUT !== undefined && ut < lastUT - 1) for (const r of history.values()) r.clear();
    lastUT = ut;
  }
  const t = chartClock();
  for (const k of charted) {
    const v = asNumber(rest[k] as TelemetryValue);
    if (v !== undefined && Number.isFinite(v)) history.get(k)!.push(t, v);
  }
  useMC.setState((s) => ({
    values: { ...s.values, ...(rest as Record<string, TelemetryValue>) },
    unknown: unknown ?? (s.unknown.length ? [] : s.unknown),
    errors: errors ?? (Object.keys(s.errors).length ? {} : s.errors),
    lastPushAt: now,
  }));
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
  if (!client) {
    patchLog(id, { status: "nak", detail: "NO LINK" });
    return false;
  }
  const r = await client.run(command);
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
    return client?.subscribe(keys);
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
  const raw = useMC((s) => s.values[K.paused]);
  const code = asNumber(raw) ?? 5;
  const linkOk = link === "open";
  return { code, linkOk, canCommand: linkOk && code === 0 };
}
