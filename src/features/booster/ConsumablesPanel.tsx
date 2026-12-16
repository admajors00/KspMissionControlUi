import { CONSUMABLES } from "../../../shared/domain/resources";
import { useTelemetry } from "../../app/hooks";
import { resource, resourceMax } from "../../core/api/keys";
import { asNumber } from "../../core/api/protocol";
import { Gauge } from "../../ui/components";

/** Gauges for the resources aboard. */
export function ConsumablesPanel() {
  const keys = CONSUMABLES.flatMap((r) => [resource(r), resourceMax(r)]);
  const vals = useTelemetry(keys);
  return (
    <div className="screen" style={{ display: "grid", gap: 6, gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", columnGap: 32 }}>
      {CONSUMABLES.map((r, i) => {
        const cur = asNumber(vals[i * 2]);
        const max = asNumber(vals[i * 2 + 1]);
        if (cur === undefined || cur < 0 || !max) return null; // -1 = not on vessel
        return <Gauge key={r} label={r.replace("MonoPropellant", "MonoProp").replace("ElectricCharge", "EC").toUpperCase()} value={cur} max={max} />;
      })}
    </div>
  );
}
