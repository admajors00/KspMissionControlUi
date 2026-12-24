import type { BurnVector } from "../../../shared/domain/state";
import { asNumber, type TelemetryValue } from "./protocol";

/** The maneuver nodes Telemachus reports, earliest first, with their place in its list. */
export function parseNodes(raw: TelemetryValue | undefined): { index: number; ut: number; dv: BurnVector }[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Record<string, TelemetryValue>[]).flatMap((n, index) => {
    const ut = asNumber(n?.UT);
    const dv = Array.isArray(n?.deltaV) ? (n.deltaV as TelemetryValue[]).map((x) => asNumber(x) ?? 0) : [];
    return ut === undefined || dv.length !== 3 ? [] : [{ index, ut, dv: dv as BurnVector }];
  });
}
