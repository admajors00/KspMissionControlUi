import type { FieldSpec } from "./fieldSpec";
import type { ModuleInit } from "./modules";

/**
 * The general-purpose modules (drawn by src/features/instruments): their settings and builders, so presets in any
 * feature can describe them without importing that feature. The kinds are saved in layouts: never rename one.
 */

export const INSTRUMENT = {
  readouts: "readouts",
  list: "list",
  chart: "chart",
  gauges: "gauges",
  dial: "dial",
  lamps: "lamps",
  masterAlarm: "master-alarm",
  toggles: "toggles",
  buttons: "buttons",
  guarded: "guarded",
  rotary: "rotary",
  slider: "slider",
  text: "text",
} as const;

export type Tone = "amber" | "green" | "red";
export type LampColor = "green" | "amber" | "red" | "white";

/**
 * One value an instrument shows: its data link (a Telemachus key or "@source.field") and how it's drawn. Each module
 * uses the settings that apply to it. `unit` may hold templates such as "/ {v.crewCapacity:num0}".
 */
export interface Field {
  key: string;
  /** Second key, for the lat/lon format (longitude). */
  key2?: string;
  label: string;
  /** Format id (instruments/formats.ts). */
  format: string;
  /** Unit override; absent = the format's own. */
  unit?: string;
  tone?: Tone;
  /** Red below / above these limits: a number, or a key to read the limit from. */
  redBelow?: number | string;
  redAbove?: number | string;
  /** The key the red limits test, when not the shown one. */
  alarmKey?: string;
  /** Readouts: size of the digits. */
  size?: "small" | "big";
  /** List rows: leave the row out while there's no value. */
  hideEmpty?: boolean;
  /** Strip charts: trace colour and height (px). */
  color?: string;
  height?: number;
  /** Gauges and dials: full scale, and the dial's zero; a number or a key. */
  max?: string;
  min?: string;
}

export type CondOp = "true" | "false" | "notFalse" | ">" | "<" | "=" | "!=";

/** A test on a value: `key op value`, or `key op ref` to compare with another key. */
export interface Condition {
  key: string;
  op: CondOp;
  value?: number | string;
  ref?: string;
}

/** Who may press a control: "signal" = the craft takes commands (default); "role" = the link is up and the role may command (time warp works without an antenna). */
export type ControlGate = "signal" | "role";

export interface FieldsConfig {
  items: Field[];
}

export interface GaugesConfig extends FieldsConfig {
  /** "column" (default) or "grid": a screen with gauges in columns. */
  layout?: "column" | "grid";
  /** Leave out gauges whose value is missing (-1: not aboard) or that have no full scale. */
  hideMissing?: boolean;
}

export interface LampItem {
  label: string;
  color: LampColor;
  blink?: boolean;
  /** On while every condition holds. */
  when: Condition[];
  /** While these hold too, the lamp shows this colour (and blinks) instead. */
  alarmWhen?: Condition[];
  alarmColor?: LampColor;
  alarmBlink?: boolean;
  /** Hover text. */
  hint?: string;
}

export interface LampsConfig {
  items: LampItem[];
}

export interface MasterAlarmConfig {
  label: string;
  /** Sounds while any of these holds, until pressed (quiet for 15 s). */
  any: Condition[];
}

export interface ToggleItem {
  label: string;
  /** Sent with the wanted state: cmd[true] / cmd[false]. */
  cmd: string;
  stateKey: string;
  tone?: Tone;
}

export interface TogglesConfig {
  items: ToggleItem[];
  /** Buttons per row; 0 = all in one row. */
  columns: number;
}

export interface ButtonItem {
  label: string;
  /** Sent as written, e.g. "t.timeWarp[0]". */
  cmd: string;
  face?: "amber" | "red";
  tone?: Tone;
  /** While this key is true the button is lit, and shows / sends these instead. */
  litKey?: string;
  litLabel?: string;
  litCmd?: string;
  /** Pressable only while these hold. */
  enabledWhen?: Condition[];
}

export interface ButtonsConfig {
  items: ButtonItem[];
  /** Buttons per row; 0 = all in one row. */
  columns: number;
  gate?: ControlGate;
}

export interface GuardedItem {
  label: string;
  cmd: string;
  /** Ask for a second flip within this many ms. */
  armMs?: number;
}

export interface GuardedConfig {
  items: GuardedItem[];
  justify?: "center" | "space-around";
}

export interface RotaryConfig {
  label: string;
  /** The current position, matched against the options' values. */
  key: string;
  /** Sent with the chosen value: cmd[value]. */
  cmd: string;
  options: { value: string; label: string }[];
  /** Degrees the stops are spread over. */
  sweep?: number;
  gate?: ControlGate;
  /** Show no position while the control is locked. */
  blankWhenLocked?: boolean;
}

export interface SliderConfig {
  label: string;
  key: string;
  /** Sent with the value: cmd[value]. */
  cmd: string;
  min: number;
  max: number;
  step: number;
  format: string;
  unit?: string;
  gate?: ControlGate;
}

export type TextStyle = "note" | "hint" | "screen" | "center" | "alert";

export interface TextConfig {
  /** May hold templates such as "{v.altitude:dist}". */
  text: string;
  style: TextStyle;
  /** Shown only while these hold. */
  when?: Condition[];
}

// ---------- builders for presets ----------

const mod = (kind: string, config: object, title?: string): ModuleInit => ({ kind, ...(title ? { title } : {}), config: config as Record<string, unknown> });

export const readouts = (items: Field[], title?: string) => mod(INSTRUMENT.readouts, { items }, title);
export const list = (items: Field[], title?: string) => mod(INSTRUMENT.list, { items }, title);
export const chart = (items: Field[], title?: string) => mod(INSTRUMENT.chart, { items }, title);
export const gauges = (items: Field[], opts: Omit<GaugesConfig, "items"> = {}, title?: string) => mod(INSTRUMENT.gauges, { items, ...opts }, title);
export const dial = (items: Field[], title?: string) => mod(INSTRUMENT.dial, { items }, title);
export const lamps = (items: LampItem[], title?: string) => mod(INSTRUMENT.lamps, { items }, title);
export const masterAlarm = (cfg: MasterAlarmConfig) => mod(INSTRUMENT.masterAlarm, cfg);
export const toggles = (items: ToggleItem[], columns = 0, title?: string) => mod(INSTRUMENT.toggles, { items, columns }, title);
export const buttons = (items: ButtonItem[], opts: Omit<ButtonsConfig, "items"> = { columns: 0 }, title?: string) => mod(INSTRUMENT.buttons, { items, ...opts }, title);
export const guarded = (items: GuardedItem[], justify: GuardedConfig["justify"] = "space-around", title?: string) => mod(INSTRUMENT.guarded, { items, justify }, title);
export const rotary = (cfg: RotaryConfig, title?: string) => mod(INSTRUMENT.rotary, cfg, title);
export const slider = (cfg: SliderConfig, title?: string) => mod(INSTRUMENT.slider, cfg, title);
export const text = (body: string, style: TextStyle = "note", when?: Condition[]) => mod(INSTRUMENT.text, { text: body, style, ...(when ? { when } : {}) });

/** A feature's own module, by kind. */
export const widget = (kind: string, config?: Record<string, unknown>, title?: string): ModuleInit => ({ kind, ...(title ? { title } : {}), ...(config ? { config } : {}) });

// ---------- data panels saved before modules ----------

/** A data panel's old field list as modules: fields of one kind next to each other shared a row, so they share a module. */
export function modulesFromFields(fields: readonly FieldSpec[]): ModuleInit[] {
  const out: { view: FieldSpec["view"]; items: Field[] }[] = [];
  for (const f of fields) {
    const { view, newRow: _, ...rest } = f;
    const item: Field = { ...rest, ...(view === "big" ? { size: "big" as const } : {}) };
    const last = out[out.length - 1];
    if (last && last.view === view && !f.newRow) last.items.push(item);
    else out.push({ view, items: [item] });
  }
  return out.map(({ view, items }) => {
    switch (view) {
      case "row":
        return list(items);
      case "chart":
        return chart(items);
      case "gauge":
        return gauges(items);
      default:
        return readouts(items);
    }
  });
}
