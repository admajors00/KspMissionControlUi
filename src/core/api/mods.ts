import { type TelemetryValue, asBool } from "./protocol";

/**
 * Optional mods, as Telemachus reports them in `a.mods` ({ mechjeb: true, kerbalism: false… }). Telemachus is the only
 * mod the UI can't do without; see docs/CODE_STANDARDS.md, "Optional mods".
 */

/** Is this mod flagged as installed in Telemachus's `a.mods` value? Unknown (no value yet) counts as not installed. */
export function modInstalled(mods: TelemetryValue | undefined, mod: string): boolean {
  return typeof mods === "object" && mods !== null && !Array.isArray(mods) && asBool(mods[mod]) === true;
}

const TITLES: Record<string, string> = {
  far: "FAR",
  mechjeb: "MECHJEB",
  scansat: "SCANSAT",
  rpm: "RASTERPROPMONITOR",
  realchute: "REALCHUTE",
  kos: "KOS",
  vesselview: "VESSELVIEW",
  astrogator: "ASTROGATOR",
  principia: "PRINCIPIA",
  kerbalism: "KERBALISM",
};
/** The name to show for a mod's `a.mods` flag. */
export const modTitle = (mod: string): string => TITLES[mod] ?? mod.toUpperCase();

/** Telemachus commands that only work with a mod installed, by prefix. */
const COMMAND_MODS: readonly (readonly [prefix: string, mod: string])[] = [["mj.", "mechjeb"]];

/** The mod a Telemachus command needs, if any. */
export function modForCommand(command: string): string | undefined {
  return COMMAND_MODS.find(([prefix]) => command.startsWith(prefix))?.[1];
}
