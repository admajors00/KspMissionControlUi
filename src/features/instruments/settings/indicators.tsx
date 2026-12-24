import type { SettingsProps } from "../../../app/panel";
import type { LampItem, LampsConfig, MasterAlarmConfig } from "../../../core/layout/instruments";
import { type Column, ConditionList, ItemTable } from "../ItemTable";
import { LAMP_OPTIONS, Note } from "./common";

/** Settings of the lamps and the master alarm. */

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

export function MasterAlarmSettings({ config, setConfig }: SettingsProps<MasterAlarmConfig>) {
  return (
    <div className="mod-opts">
      <label>
        LABEL
        <input value={config.label} onChange={(e) => setConfig({ label: e.target.value.toUpperCase() })} />
      </label>
      <label className="wide">
        SOUNDS WHILE ANY OF THESE HOLDS
        <ConditionList value={config.any} onChange={(any) => setConfig({ any })} />
      </label>
    </div>
  );
}
