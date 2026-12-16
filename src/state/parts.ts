import { useEffect } from "react";
import { create } from "zustand";
import type { SwitchboardKind } from "../../shared/ops/protocol";
import { type PartCommand, type PartInfo, describeCommand, partLabel, totals } from "../../shared/parts/types";
import { getHub, addLog, useMC } from "./store";

/**
 * The followed craft's parts, polled while any switchboard is on screen (one poll for all of them), with
 * resource rates worked out from recent totals (the symptom the team watches: "charge falling faster than
 * the loads explain").
 */

const POLL_MS = 1500;
const RATE_WINDOW_MS = 12_000;

interface Sample {
  t: number;
  totals: Record<string, number>;
}

interface PartsState {
  parts: PartInfo[];
  error: string | null;
  lastRead: number;
  history: Sample[];
}

export const useParts = create<PartsState>(() => ({ parts: [], error: null, lastRead: 0, history: [] }));

/** Units per second of each resource aboard (isolated parts included) over the last few seconds. */
export function rates(history: Sample[]): Record<string, number> {
  if (history.length < 2) return {};
  const a = history[0];
  const b = history[history.length - 1];
  const dt = (b.t - a.t) / 1000;
  if (dt < 2) return {};
  const out: Record<string, number> = {};
  for (const k of Object.keys(b.totals)) out[k] = (b.totals[k] - (a.totals[k] ?? b.totals[k])) / dt;
  return out;
}

function directory() {
  return getHub()?.krpc?.parts() ?? null;
}

let inflight = false;
async function poll() {
  if (inflight) return;
  const dir = directory();
  if (!dir) {
    useParts.setState({ parts: [], error: useMC.getState().krpcLink === "open" ? "NO CRAFT" : "KRPC LINK DOWN", history: [] });
    return;
  }
  inflight = true;
  try {
    const parts = await dir.readParts();
    const names = [...new Set(parts.flatMap((p) => p.resources.map((r) => r.name)))];
    // Rates track everything aboard, isolated parts included: switching a bank off moves its charge out of the
    // "available" total but doesn't make it disappear, and mustn't look like a sudden drain.
    const sample: Sample = {
      t: Date.now(),
      totals: Object.fromEntries(names.map((n) => {
        const t = totals(parts, n);
        return [n, t.amount + t.isolated];
      })),
    };
    const prev = useParts.getState();
    // a different craft (or staging) changes the part set: restart the rate window
    const sameSet = prev.parts.length === parts.length && prev.parts.every((p, i) => p.id === parts[i].id);
    const history = [...(sameSet ? prev.history : []), sample].filter((s) => sample.t - s.t <= RATE_WINDOW_MS);
    useParts.setState({ parts, error: null, lastRead: sample.t, history });
  } catch (e) {
    useParts.setState({ error: (e as Error).message.toUpperCase().slice(0, 80) });
  } finally {
    inflight = false;
  }
}

let watchers = 0;
let timer: ReturnType<typeof setInterval> | null = null;

/** Mount in every switchboard: polls while at least one is on screen. */
export function usePartsPolling() {
  const krpc = useMC((s) => s.krpcLink);
  const craft = useMC((s) => s.craft.resolvedId);
  useEffect(() => {
    watchers++;
    void poll();
    if (!timer) timer = setInterval(() => void poll(), POLL_MS);
    return () => {
      watchers--;
      if (watchers === 0 && timer) {
        clearInterval(timer);
        timer = null;
      }
    };
  }, []);
  useEffect(() => {
    useParts.setState({ history: [] });
    void poll();
  }, [krpc, craft]);
}

/** Listeners told about every part command this browser sends (the ops hub logs them for the debrief). */
type ActionListener = (text: string, board: SwitchboardKind | undefined, part: PartInfo | undefined) => void;
const actionListeners = new Set<ActionListener>();
export function onPartAction(l: ActionListener): () => void {
  actionListeners.add(l);
  return () => void actionListeners.delete(l);
}

/** Work a part switch; logs it locally and to the mission log. Returns an error message, or null. */
export async function partCommand(cmd: PartCommand, board?: SwitchboardKind): Promise<string | null> {
  const dir = directory();
  if (!dir) return "KRPC LINK DOWN";
  const parts = useParts.getState().parts;
  const label = (id: string) => {
    const p = parts.find((x) => x.id === id);
    return p ? partLabel(p) : "?";
  };
  const text = describeCommand(cmd, label);
  try {
    await dir.apply(cmd);
    addLog("up", text, { status: "ack" });
    const part = parts.find((p) => p.id === ("part" in cmd ? cmd.part : cmd.from));
    for (const l of actionListeners) l(text, board, part);
    void poll();
    return null;
  } catch (e) {
    const msg = (e as Error).message.toUpperCase();
    addLog("up", text, { status: "nak", detail: msg });
    return msg;
  }
}
