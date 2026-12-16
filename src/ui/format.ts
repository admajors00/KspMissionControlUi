/** Formatting helpers for console readouts. */

export function fmtNum(v: number | undefined, digits = 1): string {
  if (v === undefined || Number.isNaN(v)) return "----";
  if (!Number.isFinite(v)) return v > 0 ? "INF" : "-INF";
  return v.toFixed(digits);
}

/** Distance with SI prefix: 1234 → "1.234 km". Returns [value, unit]. */
export function fmtDist(m: number | undefined): [string, string] {
  if (m === undefined || Number.isNaN(m)) return ["----", "m"];
  if (!Number.isFinite(m)) return ["INF", "m"];
  const a = Math.abs(m);
  if (a >= 1e9) return [(m / 1e9).toFixed(3), "Gm"];
  if (a >= 1e6) return [(m / 1e6).toFixed(3), "Mm"];
  if (a >= 1e4) return [(m / 1e3).toFixed(2), "km"];
  return [m.toFixed(1), "m"];
}

/** Seconds → "T+DDD:HH:MM:SS" style (Kerbin days are 6 h). */
export function fmtMET(s: number | undefined, kerbinDays = true): string {
  if (s === undefined || !Number.isFinite(s)) return "---:--:--:--";
  const neg = s < 0;
  let t = Math.floor(Math.abs(s));
  const dayLen = kerbinDays ? 21600 : 86400;
  const d = Math.floor(t / dayLen);
  t -= d * dayLen;
  const h = Math.floor(t / 3600);
  t -= h * 3600;
  const m = Math.floor(t / 60);
  const sec = t - m * 60;
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${neg ? "-" : ""}${p(d, 3)}:${p(h)}:${p(m)}:${p(sec)}`;
}

/** Seconds → compact countdown "1h 02m 03s" / "45.2 s". */
export function fmtDuration(s: number | undefined): string {
  if (s === undefined || !Number.isFinite(s)) return "----";
  const neg = s < 0;
  const a = Math.abs(s);
  let out: string;
  if (a < 60) out = `${a.toFixed(1)}s`;
  else if (a < 3600) out = `${Math.floor(a / 60)}m ${String(Math.floor(a % 60)).padStart(2, "0")}s`;
  else if (a < 86400 * 4) out = `${Math.floor(a / 3600)}h ${String(Math.floor((a % 3600) / 60)).padStart(2, "0")}m`;
  else out = `${Math.floor(a / 21600)}d ${Math.floor((a % 21600) / 3600)}h`;
  return neg ? `-${out}` : out;
}

/** Year/day UT in Kerbin calendar: Y1 D1 base. */
export function fmtUT(ut: number | undefined): string {
  if (ut === undefined || !Number.isFinite(ut)) return "Y- D--- --:--:--";
  const year = Math.floor(ut / (426 * 21600)) + 1;
  const rem = ut % (426 * 21600);
  const day = Math.floor(rem / 21600) + 1;
  const s = Math.floor(rem % 21600);
  const p = (n: number) => String(n).padStart(2, "0");
  return `Y${year} D${String(day).padStart(3, "0")} ${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

/** Seconds → "MM:SS" or "H:MM:SS" for seven-segment clocks. */
export function fmtClock(s: number | undefined): string {
  if (s === undefined || !Number.isFinite(s)) return "--:--";
  const t = Math.max(0, Math.round(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
}

export function fmtDeg(v: number | undefined, digits = 1): string {
  return v === undefined || !Number.isFinite(v) ? "---.-" : `${v.toFixed(digits)}°`;
}

export function fmtLatLon(lat: number | undefined, lon: number | undefined): string {
  const f = (v: number | undefined, pos: string, neg: string) =>
    v === undefined || !Number.isFinite(v) ? "--.---" : `${Math.abs(v).toFixed(3)}°${v >= 0 ? pos : neg}`;
  return `${f(lat, "N", "S")} ${f(lon, "E", "W")}`;
}

/** "HH:MM:SS" of a wall-clock duration in ms. */
export function fmtElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}
