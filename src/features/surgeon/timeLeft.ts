/** "3d 4h" in Kerbin days; "—" when unknown, "∞" when it never runs out. */
export function fmtKerbinDuration(s: number): string {
  if (!Number.isFinite(s) || s < 0) return "—";
  if (s > 86400 * 999) return "∞";
  const d = Math.floor(s / 21600); // Kerbin days (6 h)
  const h = Math.floor((s % 21600) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m ${Math.floor(s % 60)}s`;
}

/** Seconds until a supply runs out (rate < 0) or a waste fills its tanks (rate > 0); Infinity if it won't. */
export function timeLeft(amount: number, max: number, rate: number | undefined, waste: boolean): number {
  if (rate === undefined) return NaN;
  if (waste) return rate > 1e-6 ? (max - amount) / rate : Infinity;
  return rate < -1e-6 ? amount / -rate : Infinity;
}
