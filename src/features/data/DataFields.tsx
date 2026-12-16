import { Fragment, useMemo } from "react";
import { useTelemetry } from "../../app/hooks";
import { asNumber, type TelemetryValue } from "../../core/api/protocol";
import type { FieldSpec } from "../../core/layout/fieldSpec";
import { Gauge, KV, SevenSeg } from "../../ui/components";
import { StripChart } from "../../widgets/StripChart";
import { fieldKeys, fieldTone, formatField, groupFields, isNumeric, rowText } from "./fields";

/** Draws a list of field specs: readouts share rows, list rows share one CRT screen, charts sit side by side. */
export function DataFields({ config: { fields } }: { config: { fields: FieldSpec[] } }) {
  const keys = useMemo(() => [...new Set(fields.flatMap(fieldKeys).filter(Boolean))], [fields]);
  const hasChart = fields.some((f) => f.view === "chart");
  const vals = useTelemetry(keys, { chart: hasChart });
  const val = (k: string | undefined): TelemetryValue | undefined => (k ? vals[keys.indexOf(k)] : undefined);
  if (!fields.length) return <div className="screen dim">NO FIELDS: IN LAYOUT EDIT, PRESS ⚙ TO ADD SOME</div>;
  return (
    <>
      {groupFields(fields).map((g, gi) => {
        const wrap = (nodes: React.ReactNode[]) => (nodes.length === 1 ? <Fragment key={gi}>{nodes}</Fragment> : <div className="row" key={gi}>{nodes}</div>);
        switch (g.view) {
          case "big":
          case "seg":
            return wrap(
              g.items.map((f, i) => {
                const { value, unit } = formatField(f, val(f.key), val(f.key2));
                return <SevenSeg key={i} label={f.label} value={value} unit={unit} tone={fieldTone(f, val(f.key))} size={g.view === "big" ? "big" : undefined} />;
              }),
            );
          case "row":
            return (
              <div className="screen" key={gi}>
                <KV rows={g.items.map((f) => [f.label, ...rowText(f, val(f.key), val(f.key2))] as [string, string, string])} />
              </div>
            );
          case "chart":
            return wrap(
              g.items.map((f, i) => (
                <StripChart key={`${i}-${f.key}`} dataKey={f.key} label={f.label} color={f.color} height={f.height} format={(x) => formatField(f, x).value} />
              )),
            );
          case "gauge":
            return (
              <div className="panel-body" key={gi}>
                {g.items.map((f, i) => {
                  const pct = f.format === "pct";
                  const raw = asNumber(val(f.key));
                  const max = f.max ? (isNumeric(f.max) ? Number(f.max) : asNumber(val(f.max))) : pct ? 1 : undefined;
                  const scale = pct ? 100 : 1;
                  return (
                    <Gauge
                      key={i}
                      label={f.label}
                      value={raw !== undefined && raw >= 0 ? raw * scale : undefined}
                      max={max !== undefined ? max * scale : undefined}
                      unit={f.unit ?? (pct ? "%" : undefined)}
                    />
                  );
                })}
              </div>
            );
        }
      })}
    </>
  );
}
