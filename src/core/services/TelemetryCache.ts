import { createStore } from "zustand/vanilla";
import type { TelemetryValue } from "../api/protocol";
import type { LinkDiagnostics, TelemetryValues } from "../links/types";

export interface TelemetryState extends LinkDiagnostics {
  values: Record<string, TelemetryValue>;
  /** Wall clock of the last batch, ms. */
  lastPushAt: number;
}

const EMPTY: TelemetryState = { values: {}, lastPushAt: 0, unknown: [], errors: {} };

/** The latest value of every streamed key. */
export class TelemetryCache {
  readonly store = createStore<TelemetryState>(() => EMPTY);

  value(key: string): TelemetryValue | undefined {
    return this.store.getState().values[key];
  }
  receive(values: TelemetryValues) {
    this.store.setState((s) => ({ values: { ...s.values, ...values }, lastPushAt: Date.now() }));
  }
  setDiagnostics({ unknown, errors }: LinkDiagnostics) {
    // keep the old (empty) objects when there is still nothing to report, so watchers don't re-render every push
    this.store.setState((s) => ({
      unknown: unknown.length || s.unknown.length ? unknown : s.unknown,
      errors: Object.keys(errors).length || Object.keys(s.errors).length ? errors : s.errors,
    }));
  }
  reset() {
    this.store.setState((s) => ({ ...EMPTY, lastPushAt: s.lastPushAt }));
  }
}
