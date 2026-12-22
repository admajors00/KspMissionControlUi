import { type ReactNode, useId } from "react";
import type { SettingsProps } from "../../app/panel";
import type {
  ButtonItem,
  ButtonsConfig,
  Condition,
  Field,
  FieldsConfig,
  GaugesConfig,
  GuardedConfig,
  GuardedItem,
  LampItem,
  LampsConfig,
  MasterAlarmConfig,
  RotaryConfig,
  SliderConfig,
  TextConfig,
  ToggleItem,
  TogglesConfig,
} from "../../core/layout/instruments";
import { FORMATS } from "./formats";
import { type Column, ConditionList, ItemTable } from "./ItemTable";
import { KeyList, useKeyCatalog } from "./keyCatalog";

/** The settings of each instrument module: an item table with the columns that apply, and the module's own options. */

const FORMAT_OPTIONS = Object.entries(FORMATS).map(([value, d]) => ({ value, label: d.label }));
const TONE_OPTIONS = [
  { value: "", label: "AMBER" },
  { value: "green", label: "GREEN" },
  { value: "red", label: "RED" },
];
const LAMP_OPTIONS = [
  { value: "amber", label: "AMBER" },
  { value: "green", label: "GREEN" },
  { value: "red", label: "RED" },
  { value: "white", label: "WHITE" },
];
const TRACE_OPTIONS = [
  { value: "", label: "GREEN" },
  { value: "#ffb000", label: "AMBER" },
  { value: "#ff6b60", label: "RED" },
  { value: "#7fd4ff", label: "CYAN" },
  { value: "#f4f1e6", label: "WHITE" },
];
const GATE_OPTIONS = [
  { value: "", label: "CRAFT TAKES COMMANDS" },
  { value: "role", label: "LINK UP AND ROLE MAY COMMAND" },
];

const KEY = (more = false): Column<Field> => ({ field: "key", label: "DATA LINK", type: "key", more });
const LABEL: Column<Field> = { field: "label", label: "LABEL", type: "label" };
const FORMAT: Column<Field> = { field: "format", label: "FORMAT", type: "select", options: FORMAT_OPTIONS };
const UNIT = (more = false): Column<Field> => ({ field: "unit", label: "UNIT", type: "text", placeholder: "auto", more });
const LON: Column<Field> = { field: "key2", label: "LONGITUDE KEY", type: "key", more: true, placeholder: "v.long", showIf: (f) => f.format === "latlon" };
const RED_BELOW: Column<Field> = { field: "redBelow", label: "RED BELOW", type: "limit", more: true };
const RED_ABOVE: Column<Field> = { field: "redAbove", label: "RED ABOVE", type: "limit", more: true };

const newField = (extra: Partial<Field> = {}): Field => ({ key: "", label: "", format: "num1", ...extra });

const Note = ({ children }: { children: ReactNode }) => <p className="dim mod-hint">{children}</p>;
const KEY_NOTE = "A DATA LINK IS ANY TELEMACHUS KEY (THE LIST HAS THE LIVE a.api CATALOG WHEN LINKED) OR A COMPUTED VALUE STARTING WITH @. UNITS MAY HOLD VALUES: / {v.crewCapacity:num0}.";

/** Settings for a module that's a list of fields. */
function fieldsSettings(columns: Column<Field>[], add: { label: string; make: () => Field }[], note = KEY_NOTE) {
  return function FieldsSettings({ config, setConfig }: SettingsProps<FieldsConfig>) {
    return (
      <>
        <ItemTable items={config.items} columns={columns} add={add} autofill onChange={(items) => setConfig({ items })} />
        <Note>{note}</Note>
      </>
    );
  };
}

export const ReadoutsSettings = fieldsSettings(
  [
    KEY(),
    LABEL,
    FORMAT,
    UNIT(),
    {
      field: "size",
      label: "SIZE",
      type: "select",
      options: [
        { value: "", label: "NORMAL" },
        { value: "big", label: "BIG" },
        { value: "small", label: "SMALL" },
      ],
    },
    { field: "tone", label: "TONE", type: "select", options: TONE_OPTIONS, more: true },
    RED_BELOW,
    RED_ABOVE,
    { field: "alarmKey", label: "LIMITS TEST THIS KEY", type: "key", more: true, placeholder: "the shown key" },
    LON,
  ],
  [{ label: "+ READOUT", make: () => newField() }],
);

export const ListSettings = fieldsSettings(
  [KEY(), LABEL, FORMAT, UNIT(), { field: "hideEmpty", label: "HIDE WHEN EMPTY", type: "check", more: true }, LON],
  [{ label: "+ ROW", make: () => newField() }],
);

export const ChartSettings = fieldsSettings(
  [
    KEY(),
    LABEL,
    FORMAT,
    { field: "color", label: "TRACE", type: "select", options: TRACE_OPTIONS },
    { field: "height", label: "HEIGHT PX", type: "number", placeholder: "150", more: true },
    UNIT(true),
  ],
  [{ label: "+ CHART", make: () => newField({ format: "num1" }) }],
  "CHARTS DRAW A TELEMACHUS KEY'S RECENT HISTORY (NOT @ COMPUTED VALUES).",
);

const GaugeTable = fieldsSettings(
  [KEY(), LABEL, { field: "max", label: "FULL SCALE", type: "limit", placeholder: "100 OR KEY" }, FORMAT, UNIT(true)],
  [{ label: "+ GAUGE", make: () => newField({ format: "num0" }) }],
  "FULL SCALE IS A NUMBER OR A KEY (r.resourceMax[LiquidFuel]). PERCENT FORMAT READS 0–1 AS 0–100 %.",
);

export function GaugesSettings(props: SettingsProps<GaugesConfig>) {
  const { config, setConfig } = props;
  return (
    <>
      <GaugeTable config={config} setConfig={setConfig} />
      <div className="mod-opts">
        <label>
          ARRANGE
          <select value={config.layout ?? "column"} onChange={(e) => setConfig({ layout: e.target.value as GaugesConfig["layout"] })}>
            <option value="column">ONE ABOVE THE OTHER</option>
            <option value="grid">COLUMNS ON A SCREEN</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={!!config.hideMissing} onChange={(e) => setConfig({ hideMissing: e.target.checked || undefined })} />
          HIDE GAUGES WITH NO VALUE (NOT ABOARD)
        </label>
      </div>
    </>
  );
}

export const DialSettings = fieldsSettings(
  [KEY(), LABEL, { field: "min", label: "ZERO", type: "limit", placeholder: "0" }, { field: "max", label: "FULL SCALE", type: "limit", placeholder: "100" }, FORMAT, UNIT(true), RED_BELOW, RED_ABOVE],
  [{ label: "+ DIAL", make: () => newField({ format: "num0" }) }],
);

const LAMP_COLUMNS: Column<LampItem>[] = [
  { field: "label", label: "LABEL", type: "label" },
  { field: "color", label: "COLOUR", type: "select", options: LAMP_OPTIONS },
  { field: "blink", label: "BLINK", type: "check" },
  { field: "when", label: "ON WHILE ALL OF THESE HOLD", type: "conditions", more: true },
  { field: "alarmWhen", label: "ALARM WHILE THESE HOLD TOO", type: "conditions", more: true },
  { field: "alarmColor", label: "ALARM COLOUR", type: "select", options: [{ value: "", label: "RED" }, ...LAMP_OPTIONS.filter((o) => o.value !== "red")], more: true },
  { field: "alarmBlink", label: "BLINK IN ALARM", type: "check", more: true },
  { field: "hint", label: "HOVER TEXT", type: "text", more: true },
];

export function LampsSettings({ config, setConfig }: SettingsProps<LampsConfig>) {
  return (
    <>
      <ItemTable items={config.items} columns={LAMP_COLUMNS} add={[{ label: "+ LAMP", make: (): LampItem => ({ label: "", color: "amber", when: [{ key: "", op: "true" }] }) }]} onChange={(items) => setConfig({ items })} />
      <Note>A LAMP IS LIT WHILE ALL ITS CONDITIONS HOLD (⚙). @link.ok IS THE TELEMACHUS LINK; @link.signalOk ALSO NEEDS THE CRAFT TO ANSWER.</Note>
    </>
  );
}

/** Conditions outside an item table, with their own key list. */
function Conditions({ value, onChange }: { value: Condition[]; onChange: (v: Condition[]) => void }) {
  const id = useId();
  return (
    <>
      <KeyList id={id} catalog={useKeyCatalog()} />
      <ConditionList value={value} listId={id} onChange={onChange} />
    </>
  );
}

export function MasterAlarmSettings({ config, setConfig }: SettingsProps<MasterAlarmConfig>) {
  return (
    <div className="mod-opts">
      <label>
        LABEL
        <input value={config.label} onChange={(e) => setConfig({ label: e.target.value.toUpperCase() })} />
      </label>
      <label className="wide">
        SOUNDS WHILE ANY OF THESE HOLDS
        <Conditions value={config.any} onChange={(any) => setConfig({ any })} />
      </label>
    </div>
  );
}

const COLUMNS_OPT = (columns: number, set: (n: number) => void) => (
  <label>
    PER ROW (0 = ONE ROW)
    <input inputMode="numeric" value={columns} onChange={(e) => set(Math.max(0, Math.min(12, Math.round(Number(e.target.value) || 0))))} />
  </label>
);

const TOGGLE_COLUMNS: Column<ToggleItem>[] = [
  { field: "label", label: "LABEL", type: "label" },
  { field: "cmd", label: "COMMAND", type: "key", placeholder: "f.sas" },
  { field: "stateKey", label: "STATE KEY", type: "key", placeholder: "v.sasValue" },
  { field: "tone", label: "LAMP", type: "select", options: [{ value: "", label: "GREEN" }, { value: "amber", label: "AMBER" }, { value: "red", label: "RED" }] },
];

export function TogglesSettings({ config, setConfig }: SettingsProps<TogglesConfig>) {
  return (
    <>
      <ItemTable items={config.items} columns={TOGGLE_COLUMNS} add={[{ label: "+ SWITCH", make: () => ({ label: "", cmd: "", stateKey: "" }) }]} onChange={(items) => setConfig({ items })} />
      <div className="mod-opts">{COLUMNS_OPT(config.columns, (columns) => setConfig({ columns }))}</div>
      <Note>EACH SWITCH SENDS ITS COMMAND WITH THE OPPOSITE OF ITS STATE KEY: f.sas[true] / f.sas[false].</Note>
    </>
  );
}

const BUTTON_COLUMNS: Column<ButtonItem>[] = [
  { field: "label", label: "LABEL", type: "label" },
  { field: "cmd", label: "COMMAND", type: "text", placeholder: "f.stage" },
  { field: "face", label: "FACE", type: "select", options: [{ value: "", label: "PLAIN" }, { value: "amber", label: "AMBER" }, { value: "red", label: "RED" }] },
  { field: "tone", label: "LIT COLOUR", type: "select", options: [{ value: "", label: "GREEN" }, { value: "amber", label: "AMBER" }, { value: "red", label: "RED" }], more: true },
  { field: "litKey", label: "LIT WHILE THIS KEY IS TRUE", type: "key", placeholder: "v.isPaused", more: true },
  { field: "litLabel", label: "LABEL WHILE LIT", type: "label", placeholder: "", more: true },
  { field: "litCmd", label: "COMMAND WHILE LIT", type: "text", more: true },
  { field: "enabledWhen", label: "PRESSABLE ONLY WHILE", type: "conditions", more: true },
];

export function ButtonsSettings({ config, setConfig }: SettingsProps<ButtonsConfig>) {
  return (
    <>
      <ItemTable items={config.items} columns={BUTTON_COLUMNS} add={[{ label: "+ BUTTON", make: () => ({ label: "", cmd: "" }) }]} onChange={(items) => setConfig({ items })} />
      <div className="mod-opts">
        {COLUMNS_OPT(config.columns, (columns) => setConfig({ columns }))}
        <GateOpt value={config.gate} onChange={(gate) => setConfig({ gate })} />
      </div>
    </>
  );
}

function GateOpt({ value, onChange }: { value: ButtonsConfig["gate"]; onChange: (g: ButtonsConfig["gate"]) => void }) {
  return (
    <label>
      USABLE WHEN
      <select value={value ?? ""} onChange={(e) => onChange((e.target.value || undefined) as ButtonsConfig["gate"])}>
        {GATE_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const GUARDED_COLUMNS: Column<GuardedItem>[] = [
  { field: "label", label: "LABEL", type: "label" },
  { field: "cmd", label: "COMMAND", type: "text", placeholder: "f.stage" },
  { field: "armMs", label: "2ND FLIP WITHIN MS", type: "number", placeholder: "NONE" },
];

export function GuardedSettings({ config, setConfig }: SettingsProps<GuardedConfig>) {
  return (
    <>
      <ItemTable items={config.items} columns={GUARDED_COLUMNS} add={[{ label: "+ SWITCH", make: () => ({ label: "", cmd: "" }) }]} onChange={(items) => setConfig({ items })} />
      <div className="mod-opts">
        <label>
          SPACING
          <select value={config.justify ?? "space-around"} onChange={(e) => setConfig({ justify: e.target.value as GuardedConfig["justify"] })}>
            <option value="space-around">SPREAD OUT</option>
            <option value="center">CENTRED</option>
          </select>
        </label>
      </div>
    </>
  );
}

const OPTION_COLUMNS: Column<{ value: string; label: string }>[] = [
  { field: "value", label: "VALUE SENT", type: "text" },
  { field: "label", label: "LABEL", type: "label" },
];

export function RotarySettings({ config, setConfig }: SettingsProps<RotaryConfig>) {
  const id = useId();
  return (
    <>
      <KeyList id={id} catalog={useKeyCatalog()} />
      <div className="mod-opts">
        <label>
          LABEL
          <input value={config.label} onChange={(e) => setConfig({ label: e.target.value.toUpperCase() })} />
        </label>
        <label>
          POSITION KEY
          <input list={id} value={config.key} onChange={(e) => setConfig({ key: e.target.value })} spellCheck={false} />
        </label>
        <label>
          COMMAND (SENT AS cmd[value])
          <input value={config.cmd} onChange={(e) => setConfig({ cmd: e.target.value })} spellCheck={false} />
        </label>
        <label>
          SWEEP °
          <input inputMode="numeric" value={config.sweep ?? ""} placeholder="270" onChange={(e) => setConfig({ sweep: Number(e.target.value) || undefined })} />
        </label>
        <GateOpt value={config.gate} onChange={(gate) => setConfig({ gate })} />
        <label className="check">
          <input type="checkbox" checked={!!config.blankWhenLocked} onChange={(e) => setConfig({ blankWhenLocked: e.target.checked || undefined })} />
          NO POSITION WHILE LOCKED
        </label>
      </div>
      <ItemTable items={config.options} columns={OPTION_COLUMNS} add={[{ label: "+ POSITION", make: () => ({ value: "", label: "" }) }]} onChange={(options) => setConfig({ options })} />
    </>
  );
}

export function SliderSettings({ config, setConfig }: SettingsProps<SliderConfig>) {
  const id = useId();
  const num = (v: string, d: number) => (Number.isFinite(Number(v)) && v.trim() !== "" ? Number(v) : d);
  return (
    <div className="mod-opts">
      <KeyList id={id} catalog={useKeyCatalog()} />
      <label>
        LABEL
        <input value={config.label} onChange={(e) => setConfig({ label: e.target.value.toUpperCase() })} />
      </label>
      <label>
        VALUE KEY
        <input list={id} value={config.key} onChange={(e) => setConfig({ key: e.target.value })} spellCheck={false} />
      </label>
      <label>
        COMMAND (SENT AS cmd[value])
        <input value={config.cmd} onChange={(e) => setConfig({ cmd: e.target.value })} spellCheck={false} />
      </label>
      <label>
        MIN
        <input inputMode="decimal" defaultValue={config.min} onBlur={(e) => setConfig({ min: num(e.target.value, config.min) })} />
      </label>
      <label>
        MAX
        <input inputMode="decimal" defaultValue={config.max} onBlur={(e) => setConfig({ max: num(e.target.value, config.max) })} />
      </label>
      <label>
        STEP
        <input inputMode="decimal" defaultValue={config.step} onBlur={(e) => setConfig({ step: num(e.target.value, config.step) })} />
      </label>
      <label>
        FORMAT
        <select value={config.format} onChange={(e) => setConfig({ format: e.target.value })}>
          {FORMAT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        UNIT
        <input value={config.unit ?? ""} placeholder="auto" onChange={(e) => setConfig({ unit: e.target.value === "" ? undefined : e.target.value })} />
      </label>
      <GateOpt value={config.gate} onChange={(gate) => setConfig({ gate })} />
    </div>
  );
}

export function TextSettings({ config, setConfig }: SettingsProps<TextConfig>) {
  return (
    <div className="mod-opts">
      <label>
        STYLE
        <select value={config.style} onChange={(e) => setConfig({ style: e.target.value as TextConfig["style"] })}>
          <option value="note">NOTE (- AND [ ] LINES BECOME A LIST)</option>
          <option value="screen">SCREEN</option>
          <option value="center">SCREEN, CENTRED</option>
          <option value="alert">ALERT (AMBER)</option>
          <option value="hint">SMALL HINT LINE</option>
        </select>
      </label>
      <label className="wide">
        TEXT ({"{v.altitude:dist}"} SHOWS A VALUE)
        <textarea rows={6} value={config.text} onChange={(e) => setConfig({ text: e.target.value })} />
      </label>
      <label className="wide">
        SHOWN ONLY WHILE (EMPTY = ALWAYS)
        <Conditions value={config.when ?? []} onChange={(when) => setConfig({ when: when.length ? when : undefined })} />
      </label>
    </div>
  );
}
