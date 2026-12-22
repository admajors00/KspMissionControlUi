import type {
  ButtonItem,
  ButtonsConfig,
  Condition,
  CondOp,
  ControlGate,
  Field,
  GaugesConfig,
  GuardedConfig,
  GuardedItem,
  LampColor,
  LampItem,
  LampsConfig,
  MasterAlarmConfig,
  RotaryConfig,
  SliderConfig,
  TextConfig,
  TextStyle,
  ToggleItem,
  TogglesConfig,
  Tone,
} from "../../core/layout/instruments";

/** Reading the instrument modules' saved settings: they come from files and older versions, so anything may be wrong. */

type Raw = Record<string, unknown>;

const isObj = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const num = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
const optStr = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);
const optNum = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const optLimit = (v: unknown): number | string | undefined => optNum(v) ?? optStr(v);
const oneOf = <T extends string>(v: unknown, all: readonly T[]): T | undefined => (all.includes(v as T) ? (v as T) : undefined);
const items = <T>(v: unknown, one: (r: Raw) => T | null): T[] => (Array.isArray(v) ? v.filter(isObj).map(one).filter((x): x is T => x !== null) : []);

/** Drop the settings left undefined, so saved layouts stay small. */
function compact<T extends object>(o: T): T {
  for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k];
  return o;
}

const TONES: readonly Tone[] = ["amber", "green", "red"];
const LAMP_COLORS: readonly LampColor[] = ["green", "amber", "red", "white"];
const OPS: readonly CondOp[] = ["true", "false", "notFalse", ">", "<", "=", "!="];
const GATES: readonly ControlGate[] = ["signal", "role"];
const STYLES: readonly TextStyle[] = ["note", "hint", "screen", "center", "alert"];

export function parseField(r: Raw): Field | null {
  if (typeof r.key !== "string") return null;
  return compact<Field>({
    key: r.key,
    key2: optStr(r.key2),
    label: str(r.label),
    format: str(r.format, "num1") || "num1",
    unit: typeof r.unit === "string" ? r.unit : undefined,
    tone: oneOf(r.tone, TONES),
    redBelow: optLimit(r.redBelow),
    redAbove: optLimit(r.redAbove),
    alarmKey: optStr(r.alarmKey),
    size: oneOf(r.size, ["small", "big"] as const),
    hideEmpty: r.hideEmpty === true || undefined,
    color: optStr(r.color),
    height: optNum(r.height),
    max: optStr(r.max) ?? (typeof r.max === "number" ? String(r.max) : undefined),
    min: optStr(r.min) ?? (typeof r.min === "number" ? String(r.min) : undefined),
  });
}

export const parseFields = (raw: Raw): { items: Field[] } => ({ items: items(raw.items, parseField) });

export function parseConditions(v: unknown): Condition[] {
  return items(v, (r) => {
    const op = oneOf(r.op, OPS);
    if (typeof r.key !== "string" || !op) return null;
    return compact<Condition>({ key: r.key, op, value: optLimit(r.value), ref: optStr(r.ref) });
  });
}

export const parseGauges = (raw: Raw): GaugesConfig => compact({ ...parseFields(raw), layout: oneOf(raw.layout, ["column", "grid"] as const), hideMissing: raw.hideMissing === true || undefined });

function parseLamp(r: Raw): LampItem | null {
  return compact<LampItem>({
    label: str(r.label),
    color: oneOf(r.color, LAMP_COLORS) ?? "amber",
    blink: r.blink === true || undefined,
    when: parseConditions(r.when),
    alarmWhen: Array.isArray(r.alarmWhen) ? parseConditions(r.alarmWhen) : undefined,
    alarmColor: oneOf(r.alarmColor, LAMP_COLORS),
    alarmBlink: r.alarmBlink === true || undefined,
    hint: optStr(r.hint),
  });
}

export const parseLamps = (raw: Raw): LampsConfig => ({ items: items(raw.items, parseLamp) });

export const parseMasterAlarm = (raw: Raw): MasterAlarmConfig => ({ label: str(raw.label, "MASTER ALARM") || "MASTER ALARM", any: parseConditions(raw.any) });

const parseToggle = (r: Raw): ToggleItem | null => (typeof r.cmd === "string" ? compact<ToggleItem>({ label: str(r.label), cmd: r.cmd, stateKey: str(r.stateKey), tone: oneOf(r.tone, TONES) }) : null);

export const parseToggles = (raw: Raw): TogglesConfig => ({ items: items(raw.items, parseToggle), columns: Math.max(0, Math.round(num(raw.columns, 0))) });

function parseButton(r: Raw): ButtonItem | null {
  if (typeof r.cmd !== "string") return null;
  return compact<ButtonItem>({
    label: str(r.label),
    cmd: r.cmd,
    face: oneOf(r.face, ["amber", "red"] as const),
    tone: oneOf(r.tone, TONES),
    litKey: optStr(r.litKey),
    litLabel: optStr(r.litLabel),
    litCmd: optStr(r.litCmd),
    enabledWhen: Array.isArray(r.enabledWhen) ? parseConditions(r.enabledWhen) : undefined,
  });
}

export const parseButtons = (raw: Raw): ButtonsConfig =>
  compact({ items: items(raw.items, parseButton), columns: Math.max(0, Math.round(num(raw.columns, 0))), gate: oneOf(raw.gate, GATES) });

const parseGuardedItem = (r: Raw): GuardedItem | null => (typeof r.cmd === "string" ? compact<GuardedItem>({ label: str(r.label), cmd: r.cmd, armMs: optNum(r.armMs) }) : null);

export const parseGuarded = (raw: Raw): GuardedConfig => compact({ items: items(raw.items, parseGuardedItem), justify: oneOf(raw.justify, ["center", "space-around"] as const) });

export function parseRotary(raw: Raw): RotaryConfig {
  return compact<RotaryConfig>({
    label: str(raw.label),
    key: str(raw.key),
    cmd: str(raw.cmd),
    options: items(raw.options, (r) => (typeof r.value === "string" ? { value: r.value, label: str(r.label, r.value) } : null)),
    sweep: optNum(raw.sweep),
    gate: oneOf(raw.gate, GATES),
    blankWhenLocked: raw.blankWhenLocked === true || undefined,
  });
}

export function parseSlider(raw: Raw): SliderConfig {
  const min = num(raw.min, 0);
  const max = num(raw.max, 1);
  return compact<SliderConfig>({
    label: str(raw.label),
    key: str(raw.key),
    cmd: str(raw.cmd),
    min,
    max: max > min ? max : min + 1,
    step: num(raw.step, 0) > 0 ? num(raw.step, 0.01) : 0.01,
    format: str(raw.format, "num2") || "num2",
    unit: typeof raw.unit === "string" ? raw.unit : undefined,
    gate: oneOf(raw.gate, GATES),
  });
}

export const parseText = (raw: Raw): TextConfig =>
  compact<TextConfig>({ text: str(raw.text), style: oneOf(raw.style, STYLES) ?? "note", when: Array.isArray(raw.when) ? parseConditions(raw.when) : undefined });
