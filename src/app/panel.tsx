import type { PanelItem } from "../../shared/config/model";
import { type ModuleInit, type ModuleSpec, modulesOf } from "../core/layout/modules";

/**
 * What a panel type is to the layout: a preset, listed in the palette, that a new panel starts from. Every panel is a
 * list of modules (see module.tsx); the preset says which modules a new panel of its type holds.
 */

export const CATEGORIES = ["GENERAL", "FLIGHT", "PROPULSION", "GUIDANCE", "TRAJECTORY", "SYSTEMS", "COMMS", "SURFACE", "MISSION OPS", "SIMSUP"] as const;
export type Category = (typeof CATEGORIES)[number];

/**
 * Something a module can't work without; the layout shows why it's missing instead of the module (layout/gates.tsx).
 * "ops": the mission ops hub. "simsup": a role with the SimSup permission. "krpc": the kRPC link, open.
 * "mod:<name>": a mod Telemachus reports in `a.mods` (core/api/mods.ts).
 */
export type Requirement = "ops" | "simsup" | "krpc" | `mod:${string}`;

type Config = Record<string, unknown>;

/** A module's settings editor, drawn in the panel settings dialog. */
export interface SettingsProps<C> {
  config: C;
  /** Merge into the module's config. */
  setConfig: (patch: Partial<C>) => void;
}

interface PanelInfo {
  /** Saved in layouts: never rename one. */
  type: string;
  title: string;
  category: Category;
  description: string;
  /** Default width in columns. */
  span: number;
  hazard?: boolean;
}

/** A panel type as the layout uses it. */
export interface PanelTypeDef extends PanelInfo {
  /** The item's modules: its own list, else the preset's. */
  modulesOf: (item: PanelItem) => ModuleSpec[];
  /** The title, when it depends on the modules. */
  titleOf?: (item: PanelItem) => string;
}

/**
 * A panel type made of modules: what the palette lists and what a new panel of the type starts with. The modules can
 * then be changed in the panel's settings. Saved panels without their own module list are drawn from `modules`, given
 * the rest of their saved config, so settings from before modules existed carry over.
 */
export interface PresetSpec extends PanelInfo {
  modules: (saved: Config, item: PanelItem) => readonly ModuleInit[];
  /** The title, when it depends on the modules (a switchboard's kind). */
  titleOf?: (modules: ModuleSpec[]) => string | undefined;
}

export function definePreset(spec: PresetSpec): PanelTypeDef {
  const { modules, titleOf, ...info } = spec;
  const of = (item: PanelItem) => modulesOf(item.config, (saved) => modules(saved, item));
  return {
    ...info,
    modulesOf: of,
    titleOf: titleOf && ((item) => titleOf(of(item)) ?? info.title),
  };
}
