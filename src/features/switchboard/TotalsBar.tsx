import { shortResource } from "../../../shared/domain/resources";
import { totals } from "../../../shared/parts/types";
import { useParts } from "../../app/hooks";
import { rates } from "../../core/services/PartsService";
import { fmtAmount, fmtRate } from "./boards";

/** Craft totals and rates of the board's resources. */
export function TotalsBar({ present, hard }: { present: string[]; hard: boolean }) {
  const parts = useParts((s) => s.parts);
  const rate = rates(useParts((s) => s.history));
  return (
    <div className="sb-totals">
      {present.map((r) => {
        const t = totals(parts, r);
        return (
          <div key={r} className="sb-total">
            <span className="sb-total-name">{shortResource(r)}</span>
            <b>{fmtAmount(t.amount)}</b>
            <span className="dim">/ {fmtAmount(t.max)}</span>
            <span className={`sb-rate ${(rate[r] ?? 0) < -0.005 ? "neg" : (rate[r] ?? 0) > 0.005 ? "pos" : ""}`}>{fmtRate(rate[r])}</span>
            {t.isolated > 0 && !hard && <span className="sb-iso">ISOLATED {fmtAmount(t.isolated)}</span>}
          </div>
        );
      })}
      {hard && <span className="sb-hard">HARD: PART LEVELS HIDDEN</span>}
    </div>
  );
}
