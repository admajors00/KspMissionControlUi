import { createStore } from "zustand/vanilla";
import type { SwitchboardKind } from "../../../shared/ops/roles";
import { type PartCommand, type PartInfo, describeCommand, partLabel, totals } from "../../../shared/parts/types";
import type { EventBus } from "../lib/events";
import { PolledTask } from "../lib/polling";
import type { GameSession } from "./GameSession";
import type { CommandLog } from "./CommandLog";
import type { AppEvents } from "./events";

const POLL_MS = 1500;
const RATE_WINDOW_MS = 12_000;

export interface PartsSample {
  t: number;
  totals: Record<string, number>;
}

export interface PartsState {
  parts: PartInfo[];
  error: string | null;
  lastRead: number;
  history: PartsSample[];
}

/** Units per second of each resource aboard (isolated parts included) over the last few seconds. */
export function rates(history: PartsSample[]): Record<string, number> {
  if (history.length < 2) return {};
  const a = history[0];
  const b = history[history.length - 1];
  const dt = (b.t - a.t) / 1000;
  if (dt < 2) return {};
  const out: Record<string, number> = {};
  for (const k of Object.keys(b.totals)) out[k] = (b.totals[k] - (a.totals[k] ?? b.totals[k])) / dt;
  return out;
}


/**
 * The followed craft's parts, polled while any panel watches them (one poll for all), with resource totals over time
 * (the symptom the team watches: "charge falling faster than the loads explain").
 */
export class PartsService {
  readonly store = createStore<PartsState>(() => ({ parts: [], error: null, lastRead: 0, history: [] }));
  private readonly poll = new PolledTask(() => this.read(), POLL_MS);

  constructor(
    private readonly session: GameSession,
    private readonly log: CommandLog,
    private readonly events: EventBus<AppEvents>,
  ) {}

  /** Keep reading until the returned function is called; starts over when the craft or a link changes. */
  watch(): () => void {
    const stop = this.poll.watch();
    const off = this.session.store.subscribe((s, prev) => {
      if (s.craft.resolvedId === prev.craft.resolvedId && s.links === prev.links) return;
      this.store.setState({ history: [] });
      void this.poll.run();
    });
    return () => {
      off();
      stop();
    };
  }

  /** Work a part switch; logs it and announces it. Returns an error message, or null. */
  async command(cmd: PartCommand, board?: SwitchboardKind): Promise<string | null> {
    const dir = this.session.parts();
    if (!dir) return "KRPC LINK DOWN";
    const { parts } = this.store.getState();
    const find = (id: string) => parts.find((p) => p.id === id);
    const text = describeCommand(cmd, (id) => {
      const p = find(id);
      return p ? partLabel(p) : "?";
    });
    try {
      await dir.apply(cmd);
      this.log.add("up", text, { status: "ack" });
      const part = find("part" in cmd ? cmd.part : cmd.from);
      this.events.emit("part.action", { text, board, part: part && partLabel(part) });
      void this.poll.run();
      return null;
    } catch (e) {
      const msg = (e as Error).message.toUpperCase();
      this.log.add("up", text, { status: "nak", detail: msg });
      return msg;
    }
  }

  private async read(): Promise<void> {
    const dir = this.session.parts();
    if (!dir) {
      this.store.setState({ parts: [], error: this.session.canReadParts() ? "NO CRAFT" : "KRPC LINK DOWN", history: [] });
      return;
    }
    try {
      const parts = await dir.readParts();
      const names = [...new Set(parts.flatMap((p) => p.resources.map((r) => r.name)))];
      // Rates track everything aboard, isolated parts included: switching a bank off moves its charge out of the
      // "available" total but doesn't make it disappear, and mustn't look like a sudden drain.
      const sample: PartsSample = {
        t: Date.now(),
        totals: Object.fromEntries(
          names.map((n) => {
            const t = totals(parts, n);
            return [n, t.amount + t.isolated];
          }),
        ),
      };
      const prev = this.store.getState();
      // a different craft (or staging) changes the part set: restart the rate window
      const sameSet = prev.parts.length === parts.length && prev.parts.every((p, i) => p.id === parts[i].id);
      const history = [...(sameSet ? prev.history : []), sample].filter((s) => sample.t - s.t <= RATE_WINDOW_MS);
      this.store.setState({ parts, error: null, lastRead: sample.t, history });
    } catch (e) {
      this.store.setState({ error: (e as Error).message.toUpperCase().slice(0, 80) });
    }
  }
}
