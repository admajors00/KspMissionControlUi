import { K } from "../api/keys";
import { asNumber } from "../api/protocol";
import { Ring, chartClock } from "../lib/ring";
import type { TelemetryValues } from "../links/types";

/** Recent values of the charted keys, kept outside React state for speed (strip charts read it every frame). */
export class HistoryRecorder {
  private readonly rings = new Map<string, Ring>();
  /** Last game UT seen; a backwards jump means revert/quickload, which starts a new chart timeline. */
  private lastUT: number | undefined;

  track(...keys: string[]) {
    for (const k of keys) if (!this.rings.has(k)) this.rings.set(k, new Ring());
  }
  get(key: string): Ring | undefined {
    return this.rings.get(key);
  }
  clear() {
    for (const r of this.rings.values()) r.clear();
    this.lastUT = undefined;
  }
  record(values: TelemetryValues) {
    const ut = asNumber(values[K.ut]);
    if (ut !== undefined) {
      if (this.lastUT !== undefined && ut < this.lastUT - 1) this.clear();
      this.lastUT = ut;
    }
    const t = chartClock();
    for (const [k, ring] of this.rings) {
      const v = asNumber(values[k]);
      if (v !== undefined && Number.isFinite(v)) ring.push(t, v);
    }
  }
}
