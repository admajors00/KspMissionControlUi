/** Pure helpers for the phosphor strip charts. */

/** A gap between samples longer than this (seconds) is drawn as a break, not a straight line across it. */
export const GAP_S = 3;

/**
 * Visible time window. Until `span` seconds of data exist, the oldest sample is pinned to the left edge so the
 * trace grows left → right; once the window is full, "now" stays at the right edge and the trace scrolls left.
 */
export function chartWindow(first: number | undefined, now: number, span: number): { tMin: number; tMax: number } {
  const tMin = first === undefined ? now - span : Math.max(first, now - span);
  return { tMin, tMax: tMin + span };
}
