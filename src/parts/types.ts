/**
 * A craft's parts as the switchboards and the fault engine see them: what each part holds and which of its
 * switches can be worked. Shared by the browser (switchboards) and the dev server (fault engine), so both
 * read and command parts the same way.
 */

export interface PartResource {
  name: string;
  amount: number;
  max: number;
  /** Flow on (the green arrow in KSP's part menu). Off = isolated: nothing flows in or out. */
  enabled: boolean;
}

export interface PartInfo {
  /** Stable for this kRPC session (the remote object id). */
  id: string;
  /** Internal part name, e.g. "batteryBankMini". */
  name: string;
  /** Display title, e.g. "Z-200 Rechargeable Battery Bank". */
  title: string;
  /** kRPC/kOS name tag set in the editor; groups parts into banks for the switchboards ("battery-B"). */
  tag: string;
  /** Set by numberDuplicates when untagged parts share a title. */
  label?: string;
  parentId: string | null;
  resources: PartResource[];
  wheel?: { active: boolean; broken: boolean };
  engine?: { active: boolean; gimballed: boolean; gimbalLocked: boolean; thrustLimit: number };
  solar?: { deployable: boolean; deployed: boolean; energyFlow: number };
  antenna?: { deployable: boolean; deployed: boolean };
  radiator?: { deployable: boolean; deployed: boolean };
  light?: { active: boolean };
  /** Stock resource converters (fuel cells, ISRU), one entry per converter on the part. */
  converters?: { name: string; active: boolean }[];
  /** Kerbalism process controllers (scrubbers, fuel cells, …). */
  processes?: { name: string; running: boolean }[];
  /** Decouplers/docking ports with a crossfeed toggle. */
  crossfeed?: { enabled: boolean };
  /** A drain valve on this part (FTE-1): drains its parent part. */
  drain?: { resources: string[]; active: boolean };
}

export type PartCommand =
  | { op: "flow"; part: string; resource: string; enabled: boolean }
  | { op: "wheel"; part: string; active: boolean }
  | { op: "engine"; part: string; active: boolean }
  | { op: "gimbalLock"; part: string; locked: boolean }
  | { op: "thrustLimit"; part: string; value: number }
  | { op: "solar"; part: string; deployed: boolean }
  | { op: "antenna"; part: string; deployed: boolean }
  | { op: "radiator"; part: string; deployed: boolean }
  | { op: "light"; part: string; active: boolean }
  | { op: "converter"; part: string; index: number; active: boolean }
  | { op: "process"; part: string; name: string; running: boolean }
  | { op: "crossfeed"; part: string; enabled: boolean }
  | { op: "transfer"; from: string; to: string; resource: string; amount: number }
  | { op: "tag"; part: string; tag: string }
  /** Fault engine only: run a drain valve (on `part`) for `resource` (comma-separated for several) at `rate` units/s, or stop it. */
  | { op: "drain"; part: string; resource: string; active: boolean; rate?: number };

/** Read a craft's parts and work their switches (interface segregation: the switchboards need only this). */
export interface PartsDirectory {
  readParts(): Promise<PartInfo[]>;
  apply(cmd: PartCommand): Promise<void>;
}

/** The label a switchboard groups a part under: its tag, else its title. */
/**
 * KSP titles can carry Unity rich-text markup, e.g. Kerbalism's "<size=1><color=#00000000>07</color></size>Life Support
 * Supply Box, small", where the invisible "07" only sorts the editor list. Drop invisible runs (fully transparent colour,
 * tiny size), then any remaining tags.
 */
export function cleanTitle(raw: string): string {
  let s = raw;
  for (let i = 0; i < 4; i++) {
    const next = s
      .replace(/<color=#[0-9a-f]{6}00>[\s\S]*?<\/color>/gi, "")
      .replace(/<color=#[0-9a-f]{3}0>[\s\S]*?<\/color>/gi, "")
      .replace(/<size=[0-2](?:\.\d+)?(?:px)?>[\s\S]*?<\/size>/gi, "")
      .replace(/<alpha=#00>[^<]*/gi, "");
    if (next === s) break;
    s = next;
  }
  return s.replace(/<\/?[a-z][^>]*>/gi, "").replace(/\s+/g, " ").trim() || raw.replace(/<[^>]*>/g, "").trim();
}

export const partLabel = (p: PartInfo) => (p.tag.trim() ? p.tag.trim() : p.label ?? p.title);

/**
 * Give untagged parts that share a title a numbered label ("Z-100 Rechargeable Battery Pack #2"), so a team without
 * a name-tag mod can still tell identical parts apart. Numbering follows the vessel's part order, the same for everyone.
 */
export function numberDuplicates(parts: PartInfo[]): PartInfo[] {
  const count = new Map<string, number>();
  for (const p of parts) if (!p.tag.trim()) count.set(p.title, (count.get(p.title) ?? 0) + 1);
  const seen = new Map<string, number>();
  return parts.map((p) => {
    if (p.tag.trim() || (count.get(p.title) ?? 0) < 2) return p;
    const n = (seen.get(p.title) ?? 0) + 1;
    seen.set(p.title, n);
    return { ...p, label: `${p.title} #${n}` };
  });
}

/** Craft totals of one resource over the given parts (flow-enabled parts only, as KSP draws them). */
export function totals(parts: PartInfo[], resource: string): { amount: number; max: number; isolated: number } {
  let amount = 0;
  let max = 0;
  let isolated = 0;
  for (const p of parts)
    for (const r of p.resources)
      if (r.name === resource) {
        if (r.enabled) {
          amount += r.amount;
          max += r.max;
        } else isolated += r.amount;
      }
  return { amount, max, isolated };
}

/** A short description of a command for the event log ("FLOW OFF battery-B ElectricCharge"). */
export function describeCommand(cmd: PartCommand, labelOf: (id: string) => string): string {
  const L = (id: string) => labelOf(id);
  switch (cmd.op) {
    case "flow":
      return `${cmd.resource} FLOW ${cmd.enabled ? "ON" : "OFF"} · ${L(cmd.part)}`;
    case "wheel":
      return `REACTION WHEEL ${cmd.active ? "ON" : "OFF"} · ${L(cmd.part)}`;
    case "engine":
      return `ENGINE ${cmd.active ? "ON" : "OFF"} · ${L(cmd.part)}`;
    case "gimbalLock":
      return `GIMBAL ${cmd.locked ? "LOCK" : "FREE"} · ${L(cmd.part)}`;
    case "thrustLimit":
      return `THRUST LIMIT ${Math.round(cmd.value * 100)}% · ${L(cmd.part)}`;
    case "solar":
      return `SOLAR ${cmd.deployed ? "EXTEND" : "RETRACT"} · ${L(cmd.part)}`;
    case "antenna":
      return `ANTENNA ${cmd.deployed ? "EXTEND" : "RETRACT"} · ${L(cmd.part)}`;
    case "radiator":
      return `RADIATOR ${cmd.deployed ? "EXTEND" : "RETRACT"} · ${L(cmd.part)}`;
    case "light":
      return `LIGHT ${cmd.active ? "ON" : "OFF"} · ${L(cmd.part)}`;
    case "converter":
      return `CONVERTER ${cmd.index + 1} ${cmd.active ? "START" : "STOP"} · ${L(cmd.part)}`;
    case "process":
      return `${cmd.name.toUpperCase()} ${cmd.running ? "ON" : "OFF"} · ${L(cmd.part)}`;
    case "crossfeed":
      return `CROSSFEED ${cmd.enabled ? "ON" : "OFF"} · ${L(cmd.part)}`;
    case "transfer":
      return `TRANSFER ${cmd.amount.toFixed(0)} ${cmd.resource} · ${L(cmd.from)} → ${L(cmd.to)}`;
    case "tag":
      return `TAG "${cmd.tag}" · ${L(cmd.part)}`;
    case "drain":
      return `DRAIN ${cmd.active ? "START" : "STOP"} ${cmd.resource} · ${L(cmd.part)}`;
  }
}
