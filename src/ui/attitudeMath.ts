/**
 * Maths for the 2D attitude indicator (artificial horizon) on the ROVER station.
 *
 * App convention for n.roll is Telemachus's: positive = left side down (right side up). "Bank" here is the
 * usual instrument convention: positive = right side down.
 */

export const bankFromTelemachus = (roll: number) => -roll;

/** Shortest signed difference a → b in degrees (-180..180]. */
export function angleDiff(a: number, b: number): number {
  let d = (((b - a) % 360) + 360) % 360;
  if (d > 180) d -= 360;
  return d;
}

/**
 * Where to draw the horizon for a given attitude: the sky/ground card turns opposite to the bank (bank right
 * → the horizon's right end rises: SVG rotate is clockwise, so rotate by -bank), and moves down as the nose
 * rises.
 */
export function horizonTransform(pitch: number, bank: number, pxPerDeg: number): { rotate: number; dy: number } {
  return { rotate: -bank, dy: Math.max(-90, Math.min(90, pitch)) * pxPerDeg };
}

export type TiltLevel = "ok" | "caution" | "warning";

/** Rollover / slope caution for a ground vehicle. */
export function tiltLevel(pitch: number, bank: number, limits = { cautionBank: 20, warnBank: 35, cautionPitch: 20, warnPitch: 30 }): TiltLevel {
  const b = Math.abs(bank);
  const p = Math.abs(pitch);
  if (b >= limits.warnBank || p >= limits.warnPitch) return "warning";
  if (b >= limits.cautionBank || p >= limits.cautionPitch) return "caution";
  return "ok";
}

/** Heading tape ticks visible around `heading`: every 5°, labelled every 10°, cardinal letters at 0/90/180/270. */
export function headingTicks(heading: number, span = 60): { offset: number; deg: number; major: boolean; label?: string }[] {
  const out: { offset: number; deg: number; major: boolean; label?: string }[] = [];
  const start = Math.ceil((heading - span / 2) / 5) * 5;
  for (let d = start; d <= heading + span / 2; d += 5) {
    const deg = ((d % 360) + 360) % 360;
    const major = deg % 10 === 0;
    const cardinal = ({ 0: "N", 90: "E", 180: "S", 270: "W" } as Record<number, string>)[deg];
    out.push({ offset: d - heading, deg, major, label: cardinal ?? (major ? String(deg / 10).padStart(2, "0") : undefined) });
  }
  return out;
}

/** "12° R" / "3° L" / "0°" for a bank angle (positive = right side down). */
export function fmtBank(bank: number | undefined): string {
  if (bank === undefined || !Number.isFinite(bank)) return "---";
  const a = Math.abs(bank);
  if (a < 0.5) return "0°";
  return `${a.toFixed(0)}° ${bank > 0 ? "R" : "L"}`;
}
