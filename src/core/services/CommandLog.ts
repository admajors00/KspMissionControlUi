import { createStore } from "zustand/vanilla";
import { K } from "../api/keys";
import { asNumber } from "../api/protocol";
import type { TelemetryCache } from "./TelemetryCache";

export interface LogEntry {
  id: number;
  at: number; // wall clock ms
  met?: number; // mission elapsed time, s
  dir: "up" | "down" | "sys";
  text: string;
  status?: "pending" | "ack" | "nak";
  detail?: string;
}

const MAX = 200;

/** The uplink/downlink log: every command with its answer, and link changes. */
export class CommandLog {
  readonly store = createStore<{ entries: LogEntry[] }>(() => ({ entries: [] }));
  private seq = 0;

  constructor(private readonly telemetry: TelemetryCache) {}

  add(dir: LogEntry["dir"], text: string, extra: Partial<LogEntry> = {}): number {
    const id = ++this.seq;
    const entry: LogEntry = { id, at: Date.now(), met: asNumber(this.telemetry.value(K.missionTime)), dir, text, ...extra };
    this.store.setState((s) => ({ entries: [...s.entries.slice(-(MAX - 1)), entry] }));
    return id;
  }
  patch(id: number, patch: Partial<LogEntry>) {
    this.store.setState((s) => ({ entries: s.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
  }
}
