/** Fixed-size ring buffer of (t, v) samples for strip charts. Samples must be pushed in time order. */
export class Ring {
  readonly t: Float64Array;
  readonly v: Float64Array;
  private head = 0;
  size = 0;

  constructor(readonly capacity = 2400) {
    this.t = new Float64Array(capacity);
    this.v = new Float64Array(capacity);
  }

  push(t: number, v: number) {
    this.t[this.head] = t;
    this.v[this.head] = v;
    this.head = (this.head + 1) % this.capacity;
    if (this.size < this.capacity) this.size++;
  }

  /** Iterate oldest → newest. */
  forEach(fn: (t: number, v: number, i: number) => void) {
    const start = (this.head - this.size + this.capacity) % this.capacity;
    for (let i = 0; i < this.size; i++) {
      const j = (start + i) % this.capacity;
      fn(this.t[j], this.v[j], i);
    }
  }

  last(): number | undefined {
    if (!this.size) return undefined;
    return this.v[(this.head - 1 + this.capacity) % this.capacity];
  }

  /** Time of the oldest sample still held. */
  firstT(): number | undefined {
    if (!this.size) return undefined;
    return this.t[(this.head - this.size + this.capacity) % this.capacity];
  }

  /** Time of the newest sample. */
  lastT(): number | undefined {
    if (!this.size) return undefined;
    return this.t[(this.head - 1 + this.capacity) % this.capacity];
  }

  clear() {
    this.head = 0;
    this.size = 0;
  }
}

/**
 * Clock for chart samples: monotonic wall time in seconds. Game UT is a poor x-axis (it freezes while
 * paused, leaps under time warp and jumps back on revert/quickload), so charts plot when data arrived.
 */
export const chartClock = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
