/**
 * Warping to the next maneuver node, as KSP's own "warp to" does it: as fast as is safe, slowing down tier by tier
 * as the time gets close. Pure; WarpToNode.ts drives it from telemetry.
 */
import { WARP_RATES } from "../../core/api/keys";
import { type TelemetryValue, asNumber } from "../../core/api/protocol";

/** Seconds before the burn starts to come out of warp, to turn the craft. */
export const WARP_LEAD = 30;
/** Real seconds a warp rate may run before reaching the target: room for the link's delay and KSP easing down. */
export const LOOKAHEAD = 10;
const G0 = 9.80665;

type Row = Record<string, TelemetryValue>;
const num = (r: Row, k: string) => asNumber(r?.[k]);

/**
 * How long a burn of `dv` (m/s) takes, from Telemachus's `dv.stages` (current stage first): each stage burns what it
 * can, at its vacuum thrust and Isp. 0 when there's nothing to go on.
 */
export function burnTime(stages: TelemetryValue | undefined, dv: number): number {
  if (!Array.isArray(stages) || !(dv > 0)) return 0;
  let left = dv, t = 0;
  for (const s of stages as Row[]) {
    const thrust = (num(s, "thrustVac") ?? 0) * 1000, isp = num(s, "ispVac") ?? 0, mass = (num(s, "startMass") ?? 0) * 1000;
    const stageDv = num(s, "deltaVVac") ?? 0;
    if (!(thrust > 0 && isp > 0 && mass > 0 && stageDv > 0)) continue;
    const ve = isp * G0;
    const use = Math.min(left, stageDv);
    t += ((mass * ve) / thrust) * (1 - Math.exp(-use / ve));
    left -= use;
    if (left <= 0) break;
  }
  return t;
}

/** Each node's time and Δv (m/s), from Telemachus's `o.maneuverNodes`. */
export function nodesOf(raw: TelemetryValue | undefined): { ut: number; dv: number }[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Row[]).flatMap((n) => {
    const ut = num(n, "UT");
    const v = Array.isArray(n?.deltaV) ? (n.deltaV as TelemetryValue[]).map((x) => asNumber(x) ?? 0) : [];
    return ut === undefined ? [] : [{ ut, dv: Math.hypot(...v) }];
  });
}

/** When to come out of warp for the next node: before half its burn and the lead. Undefined when none is ahead. */
export function warpTarget(nodes: TelemetryValue | undefined, stages: TelemetryValue | undefined, ut: number): { ut: number; node: number } | undefined {
  const next = nodesOf(nodes)
    .filter((n) => n.ut > ut)
    .sort((a, b) => a.ut - b.ut)[0];
  if (!next) return undefined;
  const at = next.ut - burnTime(stages, next.dv) / 2 - WARP_LEAD;
  return at > ut ? { ut: at, node: next.ut } : undefined;
}

/** The fastest warp (an index into the rates) that can't run past the target within LOOKAHEAD real seconds. */
export function warpIndexFor(remaining: number, rates: readonly number[] = WARP_RATES): number {
  for (let i = rates.length - 1; i > 0; i--) if (rates[i] * LOOKAHEAD < remaining) return i;
  return 0;
}
