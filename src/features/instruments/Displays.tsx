import { useEffect, useMemo, useState } from "react";
import type { ModuleProps } from "../../app/module";
import { WithValues } from "../../app/sources";
import type { FieldsConfig, GaugesConfig, LampsConfig, MasterAlarmConfig, TextConfig } from "../../core/layout/instruments";
import { Gauge, KV, Lamp, SevenSeg } from "../../ui/components";
import { Dial } from "../../ui/instruments";
import { StripChart } from "../../widgets/StripChart";
import { formatValue } from "./formats";
import { allHold, anyHolds, conditionKeys, dialReading, fieldKeys, fieldRow, fieldText, fillTemplate, gaugeMissing, gaugeReading, hasValue, templateKeys, toneOf } from "./logic";

/** The instrument modules that show values. Each streams the keys its items name and draws them as the old panels did. */

const NoItems = ({ what }: { what: string }) => <div className="screen dim">NO {what}: IN LAYOUT EDIT, PRESS ⚙ TO ADD SOME</div>;

const useFieldKeys = (items: FieldsConfig["items"]) => useMemo(() => items.flatMap(fieldKeys), [items]);

export function Readouts({ config: { items } }: ModuleProps<FieldsConfig>) {
  const keys = useFieldKeys(items);
  if (!items.length) return <NoItems what="READOUTS" />;
  return (
    <WithValues keys={keys}>
      {(read) => {
        const segs = items.map((f, i) => {
          const { value, unit } = fieldText(f, read);
          return <SevenSeg key={i} label={f.label} value={value} unit={unit} tone={toneOf(f, read)} size={f.size} />;
        });
        return segs.length === 1 ? segs[0] : <div className="row">{segs}</div>;
      }}
    </WithValues>
  );
}

export function ListScreen({ config: { items } }: ModuleProps<FieldsConfig>) {
  const keys = useFieldKeys(items);
  if (!items.length) return <NoItems what="ROWS" />;
  return (
    <WithValues keys={keys}>
      {(read) => (
        <div className="screen">
          <KV rows={items.filter((f) => !f.hideEmpty || hasValue(f, read)).map((f) => [f.label, ...fieldRow(f, read)] as [string, string, string])} />
        </div>
      )}
    </WithValues>
  );
}

export function Charts({ config: { items } }: ModuleProps<FieldsConfig>) {
  const keys = useFieldKeys(items);
  if (!items.length) return <NoItems what="CHARTS" />;
  return (
    <WithValues keys={keys} chart>
      {() => {
        const charts = items.map((f, i) => (
          <StripChart
            key={`${i}-${f.key}`}
            dataKey={f.key}
            label={f.label}
            color={f.color}
            height={f.height}
            format={(x) => {
              const { value, unit } = formatValue(f.format, f.unit, x);
              return unit === "%" ? `${value}%` : value;
            }}
          />
        ));
        return charts.length === 1 ? charts[0] : <div className="row">{charts}</div>;
      }}
    </WithValues>
  );
}

export function Gauges({ config: { items, layout, hideMissing } }: ModuleProps<GaugesConfig>) {
  const keys = useFieldKeys(items);
  if (!items.length) return <NoItems what="GAUGES" />;
  return (
    <WithValues keys={keys}>
      {(read) => {
        const shown = hideMissing ? items.filter((f) => !gaugeMissing(f, read)) : items;
        const bars = shown.map((f, i) => <Gauge key={i} label={f.label} {...gaugeReading(f, read)} />);
        return <div className={layout === "grid" ? "screen gauge-grid" : "panel-body"}>{bars}</div>;
      }}
    </WithValues>
  );
}

export function Dials({ config: { items } }: ModuleProps<FieldsConfig>) {
  const keys = useFieldKeys(items);
  if (!items.length) return <NoItems what="DIALS" />;
  return (
    <WithValues keys={keys}>
      {(read) => (
        <div className="row">
          {items.map((f, i) => {
            const { frac, text, redFrom, redTo } = dialReading(f, read);
            return <Dial key={i} label={f.label} frac={frac} value={text.value} unit={text.unit} redFrom={redFrom} redTo={redTo} />;
          })}
        </div>
      )}
    </WithValues>
  );
}

export function Lamps({ config: { items } }: ModuleProps<LampsConfig>) {
  const keys = useMemo(() => items.flatMap((l) => [...conditionKeys(l.when), ...conditionKeys(l.alarmWhen)]), [items]);
  if (!items.length) return <NoItems what="LAMPS" />;
  return (
    <WithValues keys={keys}>
      {(read) => (
        <div className="annunciators">
          {items.map((l, i) => {
            const on = allHold(l.when, read);
            const alarm = on && !!l.alarmWhen?.length && allHold(l.alarmWhen, read);
            return <Lamp key={i} label={l.label} on={on} color={alarm ? (l.alarmColor ?? "red") : l.color} blink={alarm ? l.alarmBlink : l.blink} title={l.hint} />;
          })}
        </div>
      )}
    </WithValues>
  );
}

/** How long a press quietens the master alarm. */
const ACK_MS = 15_000;

export function MasterAlarm({ config: { label, any } }: ModuleProps<MasterAlarmConfig>) {
  const keys = useMemo(() => conditionKeys(any), [any]);
  const [ackAt, setAckAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  return (
    <WithValues keys={keys}>
      {(read) => {
        const on = anyHolds(any, read) && now - ackAt > ACK_MS;
        return (
          <button type="button" className={`master-alarm ${on ? "on" : ""}`} onClick={() => setAckAt(Date.now())} aria-label={`${label} — press to acknowledge`}>
            {label}
          </button>
        );
      }}
    </WithValues>
  );
}

const TEXT_CLASS: Record<TextConfig["style"], string> = { note: "screen note-text", hint: "dim text-hint", screen: "screen", center: "screen text-center", alert: "screen amber" };

/** Text: a note (lines starting "- " or "[ ] " become a list), a hint line, a screen, or an alert; with {key:format} values. */
export function TextBlock({ config: { text, style, when } }: ModuleProps<TextConfig>) {
  const keys = useMemo(() => [...templateKeys(text), ...conditionKeys(when)], [text, when]);
  const body = text.trim();
  if (!body) return style === "note" ? <div className="screen dim">EMPTY NOTE: IN LAYOUT EDIT, PRESS ⚙ TO WRITE IT</div> : null;
  return (
    <WithValues keys={keys}>
      {(read) => {
        if (!allHold(when, read)) return null;
        const lines = fillTemplate(body, read).split("\n");
        if (style === "hint") return <p className={TEXT_CLASS.hint}>{lines.join(" ")}</p>;
        return <div className={TEXT_CLASS[style]}>{style === "note" ? lines.map(noteLine) : lines.map((l, i) => <div key={i}>{l || " "}</div>)}</div>;
      }}
    </WithValues>
  );
}

function noteLine(line: string, i: number) {
  if (/^\s*(-|\[ ?\]|\[x\])\s/i.test(line))
    return (
      <div key={i} className="note-li">
        {line.replace(/^\s*-\s/, "• ").replace(/^\s*\[ ?\]\s/, "☐ ").replace(/^\s*\[x\]\s/i, "☑ ")}
      </div>
    );
  return <div key={i}>{line || " "}</div>;
}
