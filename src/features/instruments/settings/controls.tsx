import type { SettingsProps } from "../../../app/panel";
import type { ButtonItem, ButtonsConfig, GuardedConfig, GuardedItem, RotaryConfig, SliderConfig, ToggleItem, TogglesConfig } from "../../../core/layout/instruments";
import { type Column, ItemTable } from "../ItemTable";
import { KeyPicker } from "../../../widgets/KeyPicker";
import { FORMAT_OPTIONS, GATE_OPTIONS, Note } from "./common";

/** Settings of the modules that send commands: toggles, buttons, guarded switches, rotary and slider. */

const COLUMNS_OPT = (columns: number, set: (n: number) => void) => (
  <label>
    PER ROW (0 = ONE ROW)
    <input inputMode="numeric" value={columns} onChange={(e) => set(Math.max(0, Math.min(12, Math.round(Number(e.target.value) || 0))))} />
  </label>
);

const TOGGLE_COLUMNS: Column<ToggleItem>[] = [
  { field: "label", label: "LABEL", type: "label" },
  { field: "cmd", label: "COMMAND", type: "text", placeholder: "f.sas" },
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
  return (
    <>
      <div className="mod-opts">
        <label>
          LABEL
          <input value={config.label} onChange={(e) => setConfig({ label: e.target.value.toUpperCase() })} />
        </label>
        <label>
          POSITION KEY
          <KeyPicker value={config.key} onChange={(key) => setConfig({ key })} label="Position key" />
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
  const num = (v: string, d: number) => (Number.isFinite(Number(v)) && v.trim() !== "" ? Number(v) : d);
  return (
    <div className="mod-opts">
      <label>
        LABEL
        <input value={config.label} onChange={(e) => setConfig({ label: e.target.value.toUpperCase() })} />
      </label>
      <label>
        VALUE KEY
        <KeyPicker value={config.key} onChange={(key) => setConfig({ key })} label="Value key" />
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
