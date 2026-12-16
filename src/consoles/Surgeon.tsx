import { K } from "../api/keys";
import { asNumber } from "../api/protocol";
import { totals } from "../../shared/parts/types";
import { rates, useParts, usePartsPolling } from "../state/parts";
import { useDifficulty } from "../state/ops";
import { useMC, useTelemetry } from "../state/store";
import { SevenSeg } from "../ui/components";

/** Consumables (time until empty) and wastes (time until full), as KerbalismConfig names them. */
const SUPPLIES = ["Oxygen", "Food", "Water", "Nitrogen"];
const WASTES = ["CarbonDioxide", "WasteWater", "Waste"];

export function fmtDuration(s: number): string {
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

/**
 * SURGEON — crew health with Kerbalism: life-support levels, how long they last at the current rates, and
 * the life-support switchboard (processes such as scrubbers). Radiation and stress live inside Kerbalism and
 * aren't reachable through kRPC, so they're not shown here.
 */
export function LifeSupportPanel() {
  usePartsPolling();
  const parts = useParts((s) => s.parts);
  const history = useParts((s) => s.history);
  const krpc = useMC((s) => s.krpcLink);
  const hard = useDifficulty() === "hard";
  const [crew, cap] = useTelemetry([K.crewCount, K.crewCapacity] as const);
  const rate = rates(history);
  const present = [...SUPPLIES, ...WASTES].filter((r) => parts.some((p) => p.resources.some((x) => x.name === r && x.max > 0)));
  return (
    <>
        <div className="row">
          <SevenSeg label="CREW" value={String(asNumber(crew) ?? "--")} unit={`/ ${asNumber(cap) ?? "--"}`} tone="green" />
        </div>
        {krpc !== "open" ? (
          <div className="screen amber">LIFE SUPPORT NEEDS THE KRPC LINK.</div>
        ) : present.length === 0 ? (
          <div className="screen dim">NO KERBALISM LIFE-SUPPORT RESOURCES ON THIS CRAFT (KERBALISM NOT INSTALLED, OR AN UNCREWED CRAFT).</div>
        ) : (
          <div className="ls-grid">
            {present.map((r) => {
              const t = totals(parts, r);
              const waste = WASTES.includes(r);
              const left = timeLeft(t.amount, t.max, rate[r], waste);
              const low = Number.isFinite(left) && left < 3600;
              return (
                <div key={r} className={`ls-cell ${low ? "low" : ""}`}>
                  <div className="name">{r.replace("CarbonDioxide", "CO₂").toUpperCase()}</div>
                  <div className="big">{hard ? `${Math.round((t.amount / Math.max(1e-9, t.max)) * 100)}%` : `${t.amount.toFixed(1)} / ${t.max.toFixed(0)}`}</div>
                  <div className="dim" style={{ fontSize: 12 }}>
                    {rate[r] === undefined ? "RATE —" : `${rate[r] >= 0 ? "+" : "−"}${Math.abs(rate[r]).toFixed(4)}/s`} · {waste ? "FULL IN" : "LASTS"} {fmtDuration(left)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="dim" style={{ fontSize: 11, margin: "6px 0 0" }}>
          TIMES ARE AT THE LAST 12 SECONDS' RATES (KERBIN DAYS OF 6 H). RADIATION AND STRESS ARE TRACKED INSIDE KERBALISM AND AREN'T AVAILABLE THROUGH KRPC.
        </p>
    </>
  );
}
