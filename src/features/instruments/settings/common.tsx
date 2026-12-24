import type { ReactNode } from "react";
import type { SettingsProps } from "../../../app/panel";
import type { Field, FieldsConfig } from "../../../core/layout/instruments";
import { FORMATS } from "../formats";
import { type Column, ItemTable } from "../ItemTable";

/** The settings of each instrument module: an item table with the columns that apply, and the module's own options. */

export const FORMAT_OPTIONS = Object.entries(FORMATS).map(([value, d]) => ({ value, label: d.label }));
export const TONE_OPTIONS = [
  { value: "", label: "AMBER" },
  { value: "green", label: "GREEN" },
  { value: "red", label: "RED" },
];
export const LAMP_OPTIONS = [
  { value: "amber", label: "AMBER" },
  { value: "green", label: "GREEN" },
  { value: "red", label: "RED" },
  { value: "white", label: "WHITE" },
];
export const TRACE_OPTIONS = [
  { value: "", label: "GREEN" },
  { value: "#ffb000", label: "AMBER" },
  { value: "#ff6b60", label: "RED" },
  { value: "#7fd4ff", label: "CYAN" },
  { value: "#f4f1e6", label: "WHITE" },
];
export const GATE_OPTIONS = [
  { value: "", label: "CRAFT TAKES COMMANDS" },
  { value: "role", label: "LINK UP AND ROLE MAY COMMAND" },
];

export const KEY = (more = false): Column<Field> => ({ field: "key", label: "DATA LINK", type: "key", more });
export const LABEL: Column<Field> = { field: "label", label: "LABEL", type: "label" };
export const FORMAT: Column<Field> = { field: "format", label: "FORMAT", type: "select", options: FORMAT_OPTIONS };
export const UNIT = (more = false): Column<Field> => ({ field: "unit", label: "UNIT", type: "text", placeholder: "auto", more });
export const LON: Column<Field> = { field: "key2", label: "LONGITUDE KEY", type: "key", more: true, placeholder: "v.long", showIf: (f) => f.format === "latlon" };
export const RED_BELOW: Column<Field> = { field: "redBelow", label: "RED BELOW", type: "limit", more: true };
export const RED_ABOVE: Column<Field> = { field: "redAbove", label: "RED ABOVE", type: "limit", more: true };

export const newField = (extra: Partial<Field> = {}): Field => ({ key: "", label: "", format: "num1", ...extra });

export const Note = ({ children }: { children: ReactNode }) => <p className="dim mod-hint">{children}</p>;
export const KEY_NOTE = "A DATA LINK IS ANY TELEMACHUS KEY (THE LIST HAS THE LIVE a.api CATALOG WHEN LINKED) OR A COMPUTED VALUE STARTING WITH @. UNITS MAY HOLD VALUES: / {v.crewCapacity:num0}.";

/** Settings for a module that's a list of fields. */
export function fieldsSettings(columns: Column<Field>[], add: { label: string; make: () => Field }[], note = KEY_NOTE) {
  return function FieldsSettings({ config, setConfig }: SettingsProps<FieldsConfig>) {
    return (
      <>
        <ItemTable items={config.items} columns={columns} add={add} autofill onChange={(items) => setConfig({ items })} />
        <Note>{note}</Note>
      </>
    );
  };
}
