// Wire protocol for the Telemachus `/datalink` WebSocket (KSPWebSocketService.cs).

/** Message the client sends. Every field is optional; the server merges them. */
export interface ClientMessage {
  "+"?: string[];
  "-"?: string[];
  run?: string[];
  rate?: number;
  binary?: string[];
}

export type TelemetryValue = number | string | boolean | null | TelemetryValue[] | { [k: string]: TelemetryValue };

/** One server push: values keyed by API string, plus optional diagnostics. */
export interface ServerPush {
  unknown?: string[];
  errors?: Record<string, string>;
  [apiString: string]: TelemetryValue | undefined;
}

/**
 * `p.paused` codes (SystemHandlers.partPaused). While non-zero, the f.*, mj.* and other
 * mod handlers return this code in place of their real value.
 * MechJeb actions reuse 5 to mean "MechJeb not installed".
 */
export enum Signal {
  Ok = 0,
  Paused = 1,
  PowerLoss = 2,
  Deactivated = 3,
  NoAntenna = 4,
  NotInFlight = 5,
  /** kRPC only: the selected craft is beyond physics range, so it ignores control input. */
  OnRails = 6,
}

export const SIGNAL_TEXT: Record<number, string> = {
  0: "NOMINAL",
  1: "GAME PAUSED",
  2: "NO POWER",
  3: "ANTENNA OFF",
  4: "NO ANTENNA",
  5: "NOT IN FLIGHT",
  6: "ON RAILS",
};

/** Normalize a value from a push: "NaN"/"Infinity" strings become numbers, bare "nan" becomes NaN. */
export function normalizeValue(v: TelemetryValue | undefined): TelemetryValue | undefined {
  if (typeof v === "string") {
    const s = v.trim();
    if (s === "NaN" || s.toLowerCase() === "nan") return Number.NaN;
    if (s === "Infinity" || s === "+Infinity") return Number.POSITIVE_INFINITY;
    if (s === "-Infinity") return Number.NEGATIVE_INFINITY;
  }
  return v;
}

/** Parse a raw text frame. Telemachus can emit bare `nan` tokens, which aren't valid JSON. */
export function parsePush(text: string): ServerPush {
  let obj: ServerPush;
  try {
    obj = JSON.parse(text);
  } catch {
    obj = JSON.parse(text.replace(/([:\[,]\s*)(-?)(nan|NaN|-?Infinity)(?=\s*[,\]}])/g, '$1"$2$3"'));
  }
  for (const k of Object.keys(obj)) {
    if (k === "unknown" || k === "errors") continue;
    obj[k] = normalizeValue(obj[k]);
  }
  return obj;
}

/** Build an action string such as `f.setThrottle[0.5]`. Arguments may not contain commas. */
export function action(key: string, ...args: (string | number | boolean)[]): string {
  if (args.length === 0) return key;
  for (const a of args) {
    if (String(a).includes(",") || String(a).includes("]")) throw new Error(`Invalid argument for ${key}: ${a}`);
  }
  return `${key}[${args.join(",")}]`;
}

export function asNumber(v: TelemetryValue | undefined): number | undefined {
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) return Number(v);
  return undefined;
}

export function asBool(v: TelemetryValue | undefined): boolean | undefined {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") return v.toLowerCase() === "true";
  return undefined;
}
