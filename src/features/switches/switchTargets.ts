import { type PartCommand, type PartInfo, partLabel } from "../../../shared/parts/types";
import { CMD, K, MECHJEB, SAS_MODES } from "../../core/api/keys";

/**
 * Command switches: what a custom switch is connected to, and how its state is read. Pure (unit tested); the
 * panels in this feature draw and send.
 */

export type SwitchStyle = "toggle" | "push" | "guarded";
export type Tone = "green" | "amber" | "red";

/** A game command through Telemachus (or kRPC's mapping of it). */
export interface CommandTarget {
  kind: "command";
  /** e.g. "f.sas", "f.stage", "f.setSASMode". */
  command: string;
  /** Fixed argument for push switches: sends `command[arg]`. */
  arg?: string;
  /** Telemetry key whose truth lights the switch (and, with `toggle`, is inverted on each press). */
  stateKey?: string;
  /** Send `command[true|false]`, the opposite of `stateKey`'s value. */
  toggle?: boolean;
}

export type PartAction = "flow" | "solar" | "antenna" | "radiator" | "light" | "wheel" | "engine" | "gimbal" | "crossfeed" | "converter" | "process";

/** One part's action through kRPC; the part is found by its label (name tag, or numbered title) on the followed craft. */
export interface PartTarget {
  kind: "part";
  part: string;
  action: PartAction;
  /** flow: which resource. */
  resource?: string;
  /** converter: which converter on the part. */
  index?: number;
  /** process: which Kerbalism process. */
  name?: string;
}

export interface SwitchDef {
  id: string;
  label: string;
  style: SwitchStyle;
  tone?: Tone;
  /** Role ids allowed to work it; empty = any role that may command. */
  roles?: string[];
  target: CommandTarget | PartTarget;
}

// ---------- game command presets ----------

export interface Preset {
  id: string;
  group: string;
  label: string;
  style: SwitchStyle;
  tone?: Tone;
  target: CommandTarget;
}

const toggle = (id: string, label: string, command: string, stateKey: string, tone?: Tone): Preset => ({ id, group: "SYSTEMS", label, style: "toggle", tone, target: { kind: "command", command, stateKey, toggle: true } });
const push = (group: string, id: string, label: string, command: string, arg?: string, style: SwitchStyle = "push", tone?: Tone): Preset => ({ id, group, label, style, tone, target: { kind: "command", command, ...(arg !== undefined ? { arg } : {}) } });

export const COMMAND_PRESETS: Preset[] = [
  toggle("sas", "SAS", CMD.sas, K.sasValue),
  toggle("rcs", "RCS", CMD.rcs, K.rcsValue),
  toggle("gear", "GEAR", CMD.gear, K.gearValue),
  toggle("brakes", "BRAKES", CMD.brake, K.brakeValue, "amber"),
  toggle("lights", "LIGHTS", CMD.light, K.lightValue, "amber"),
  toggle("precision", "PRECISION", CMD.precision, K.precisionValue, "amber"),
  ...Array.from({ length: 10 }, (_, i) => ({ ...toggle(`ag${i + 1}`, `AG ${i + 1}`, CMD.ag(i + 1), CMD.agValue(i + 1), "amber"), group: "ACTION GROUPS" })),
  push("FLIGHT", "stage", "STAGE", CMD.stage, undefined, "guarded"),
  push("FLIGHT", "abort", "ABORT", CMD.abort, undefined, "guarded", "red"),
  push("FLIGHT", "throttle-full", "THROTTLE FULL", CMD.throttleFull, undefined, "push", "amber"),
  push("FLIGHT", "throttle-cut", "THROTTLE CUT", CMD.throttleZero, undefined, "push", "red"),
  push("FLIGHT", "clear-target", "CLEAR TARGET", CMD.clearTarget),
  ...SAS_MODES.map((m) => push("SAS MODE", `sas-${m}`, `SAS ${m.toUpperCase()}`, CMD.setSASMode, m)),
  push("TIME", "warp-stop", "WARP STOP", CMD.timeWarp, "0", "push", "red"),
  push("TIME", "pause", "PAUSE", CMD.pause, undefined, "push", "amber"),
  push("TIME", "unpause", "RESUME", CMD.unpause),
  push("TIME", "map", "MAP VIEW", CMD.mapToggle),
  push("TIME", "quicksave", "QUICKSAVE", CMD.quickSave, undefined, "guarded"),
  push("TIME", "quickload", "QUICKLOAD", CMD.quickLoad, undefined, "guarded", "red"),
  ...MECHJEB.map(([cmd, label]) => push("MECHJEB", `mj-${cmd}`, `MJ ${label}`, cmd)),
];

/** The command string a press sends, given the switch's current state (for toggles). */
export function commandToSend(t: CommandTarget, on: boolean | undefined): string {
  if (t.toggle) return `${t.command}[${!on}]`;
  return t.arg !== undefined && t.arg !== "" ? `${t.command}[${t.arg}]` : t.command;
}

// ---------- part actions ----------

export interface PartActionOption {
  action: PartAction;
  label: string;
  resource?: string;
  index?: number;
  name?: string;
}

/** What a part can be switched by: one entry per switchable thing on it. */
export function partActions(p: PartInfo): PartActionOption[] {
  const out: PartActionOption[] = [];
  for (const r of p.resources) if (r.max > 0) out.push({ action: "flow", label: `${r.name} FLOW`, resource: r.name });
  if (p.solar?.deployable) out.push({ action: "solar", label: "SOLAR EXTEND/RETRACT" });
  if (p.antenna?.deployable) out.push({ action: "antenna", label: "ANTENNA EXTEND/RETRACT" });
  if (p.radiator?.deployable) out.push({ action: "radiator", label: "RADIATOR EXTEND/RETRACT" });
  if (p.light) out.push({ action: "light", label: "LIGHT ON/OFF" });
  if (p.wheel) out.push({ action: "wheel", label: "REACTION WHEEL ON/OFF" });
  if (p.engine) out.push({ action: "engine", label: "ENGINE ACTIVE/SHUTDOWN" });
  if (p.engine?.gimballed) out.push({ action: "gimbal", label: "GIMBAL FREE/LOCKED" });
  if (p.crossfeed) out.push({ action: "crossfeed", label: "CROSSFEED ON/OFF" });
  p.converters?.forEach((c, i) => out.push({ action: "converter", label: `${c.name.toUpperCase()} START/STOP`, index: i }));
  p.processes?.forEach((pr) => out.push({ action: "process", label: `${pr.name.toUpperCase()} RUN/STOP`, name: pr.name }));
  return out;
}

export function findPart(parts: PartInfo[], label: string): PartInfo | undefined {
  return parts.find((p) => partLabel(p) === label) ?? parts.find((p) => p.tag === label) ?? parts.find((p) => p.title === label);
}

/** Is the part's action "on"? undefined when the part or the thing on it isn't there. */
export function partState(parts: PartInfo[], t: PartTarget): boolean | undefined {
  const p = findPart(parts, t.part);
  if (!p) return undefined;
  switch (t.action) {
    case "flow":
      return p.resources.find((r) => r.name === t.resource)?.enabled;
    case "solar":
      return p.solar?.deployed;
    case "antenna":
      return p.antenna?.deployed;
    case "radiator":
      return p.radiator?.deployed;
    case "light":
      return p.light?.active;
    case "wheel":
      return p.wheel?.active;
    case "engine":
      return p.engine?.active;
    case "gimbal":
      return p.engine ? !p.engine.gimbalLocked : undefined;
    case "crossfeed":
      return p.crossfeed?.enabled;
    case "converter":
      return p.converters?.[t.index ?? 0]?.active;
    case "process":
      return p.processes?.find((x) => x.name === t.name)?.running;
  }
}

/** The kRPC part command that flips the action, or null if the part isn't on the craft. */
export function partCommandFor(parts: PartInfo[], t: PartTarget): PartCommand | null {
  const p = findPart(parts, t.part);
  const on = partState(parts, t);
  if (!p || on === undefined) return null;
  const part = p.id;
  switch (t.action) {
    case "flow":
      return { op: "flow", part, resource: t.resource ?? "", enabled: !on };
    case "solar":
      return { op: "solar", part, deployed: !on };
    case "antenna":
      return { op: "antenna", part, deployed: !on };
    case "radiator":
      return { op: "radiator", part, deployed: !on };
    case "light":
      return { op: "light", part, active: !on };
    case "wheel":
      return { op: "wheel", part, active: !on };
    case "engine":
      return { op: "engine", part, active: !on };
    case "gimbal":
      return { op: "gimbalLock", part, locked: on };
    case "crossfeed":
      return { op: "crossfeed", part, enabled: !on };
    case "converter":
      return { op: "converter", part, index: t.index ?? 0, active: !on };
    case "process":
      return { op: "process", part, name: t.name ?? "", running: !on };
  }
}

// ---------- permissions ----------

/** Who may work a switch: with no role (solo play) anyone; else a commanding role, and one listed if any are. */
export function mayOperate(sw: SwitchDef, role: string | undefined, roleMayCommand: boolean): boolean {
  if (!roleMayCommand) return false;
  if (role === undefined || !sw.roles?.length) return true;
  return sw.roles.includes(role);
}

// ---------- validation ----------

const ACTIONS: PartAction[] = ["flow", "solar", "antenna", "radiator", "light", "wheel", "engine", "gimbal", "crossfeed", "converter", "process"];

export function sanitizeSwitches(raw: unknown): SwitchDef[] {
  if (!Array.isArray(raw)) return [];
  const out: SwitchDef[] = [];
  for (const s of raw.slice(0, 64)) {
    if (!s || typeof s !== "object") continue;
    const o = s as Record<string, unknown>;
    const t = (o.target ?? {}) as Record<string, unknown>;
    let target: CommandTarget | PartTarget | null = null;
    if (t.kind === "part" && typeof t.part === "string" && ACTIONS.includes(t.action as PartAction)) {
      target = {
        kind: "part",
        part: t.part,
        action: t.action as PartAction,
        ...(typeof t.resource === "string" ? { resource: t.resource } : {}),
        ...(typeof t.index === "number" ? { index: t.index } : {}),
        ...(typeof t.name === "string" ? { name: t.name } : {}),
      };
    } else if (typeof t.command === "string") {
      target = {
        kind: "command",
        command: t.command,
        ...(typeof t.arg === "string" ? { arg: t.arg } : {}),
        ...(typeof t.stateKey === "string" && t.stateKey ? { stateKey: t.stateKey } : {}),
        ...(t.toggle === true ? { toggle: true } : {}),
      };
    }
    if (!target) continue;
    out.push({
      id: typeof o.id === "string" ? o.id : Math.random().toString(36).slice(2, 9),
      label: typeof o.label === "string" ? o.label.slice(0, 24) : "SWITCH",
      style: o.style === "toggle" || o.style === "guarded" ? o.style : "push",
      ...(o.tone === "green" || o.tone === "amber" || o.tone === "red" ? { tone: o.tone } : {}),
      ...(Array.isArray(o.roles) ? { roles: o.roles.filter((r): r is string => typeof r === "string") } : {}),
      target,
    });
  }
  return out;
}
