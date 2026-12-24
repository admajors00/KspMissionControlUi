import { CREW_SUPPLIES, CREW_WASTES, shortResource } from "../../../shared/domain/resources";
import { totals } from "../../../shared/parts/types";
import { useDifficulty, useLinkState, useNumbers, useParts, usePartsPolling } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { KRPC } from "../../core/links/ids";
import { rates } from "../../core/services/PartsService";
import { SevenSeg } from "../../ui/components";
import { NeedsKrpc } from "../../widgets/Needs";
import { fmtKerbinDuration, timeLeft } from "./timeLeft";

/**
 * SURGEON — crew health with Kerbalism: life-support levels, how long they last at the current rates, and
 * the life-support switchboard (processes such as scrubbers). Radiation and stress live inside Kerbalism and
 * aren't reachable through kRPC, so they're not shown here.
 */
export function LifeSupportPanel() {
  usePartsPolling();
  const parts = useParts((s) => s.parts);
  const history = useParts((s) => s.history);
  const krpc = useLinkState(KRPC);
  const hard = useDifficulty() === "hard";
  const { crew, seats } = useNumbers({ crew: K.crewCount, seats: K.crewCapacity });
  const rate = rates(history);
  const present = [...CREW_SUPPLIES, ...CREW_WASTES].filter((r) => parts.some((p) => p.resources.some((x) => x.name === r && x.max > 0)));
  return (
    <>
      <div className="row">
        <SevenSeg label="CREW" value={String(crew ?? "--")} unit={`/ ${seats ?? "--"}`} tone="green" />
      </div>
      {krpc !== "open" ? (
        <NeedsKrpc what="LIFE SUPPORT" />
      ) : present.length === 0 ? (
        <div className="screen dim">NO KERBALISM LIFE-SUPPORT RESOURCES ON THIS CRAFT (KERBALISM NOT INSTALLED, OR AN UNCREWED CRAFT).</div>
      ) : (
        <div className="ls-grid">
          {present.map((r) => {
            const t = totals(parts, r);
            const waste = CREW_WASTES.includes(r);
            const left = timeLeft(t.amount, t.max, rate[r], waste);
            const low = Number.isFinite(left) && left < 3600;
            return (
              <div key={r} className={`ls-cell ${low ? "low" : ""}`}>
                <div className="name">{shortResource(r).toUpperCase()}</div>
                <div className="big">{hard ? `${Math.round((t.amount / Math.max(1e-9, t.max)) * 100)}%` : `${t.amount.toFixed(1)} / ${t.max.toFixed(0)}`}</div>
                <div className="dim" style={{ fontSize: 12 }}>
                  {rate[r] === undefined ? "RATE —" : `${rate[r] >= 0 ? "+" : "−"}${Math.abs(rate[r]).toFixed(4)}/s`} · {waste ? "FULL IN" : "LASTS"} {fmtKerbinDuration(left)}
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
