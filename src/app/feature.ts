import type { ReactNode } from "react";
import type { AutoLink } from "../core/links/autoLinks";
import type { ControlScheme } from "../core/services/KeyboardControl";
import type { ModuleTypeDef } from "./module";
import type { PanelTypeDef } from "./panel";
import type { Services } from "./services";
import type { SourceDef } from "./sources";

/**
 * A feature: a folder under src/features whose index.ts exports one of these, listed in features/index.ts. Everything
 * it adds to the app is declared here, so adding or removing a feature touches nothing else.
 */
export interface FeatureModule {
  id: string;
  /** Panel types (presets) for the palette. */
  panels?: readonly PanelTypeDef[];
  /** Module types any panel can hold. */
  modules?: readonly ModuleTypeDef[];
  /** Values the feature works out, that modules can read as "@<source>.<field>". */
  sources?: readonly SourceDef[];
  /** Sections of the LINK dialog, for an optional link. */
  linkSettings?: readonly LinkSettingsSection[];
  /** Links that switch themselves on when the game answers on them. */
  autoLinks?: (s: Services) => AutoLink[];
  /** What the armed keyboard can do. The first one listed in the app is the default. */
  controlSchemes?: (s: Services) => ControlScheme[];
  /**
   * Prefixes of the keys its modules save per copy (`mc.map.` + copyKey). Those of panels no longer in the layout are
   * removed when the app starts.
   */
  savedPerCopy?: readonly string[];
  /** Work that goes on whatever is on screen. Returns the function that stops it. */
  start?: (s: Services) => () => void;
}

/** One optional link's settings in the LINK dialog. `V` is what its form edits. */
export interface LinkSettings<V> {
  id: string;
  load: (s: Services) => V;
  /** Called after the Telemachus host is set and before the session reconnects. */
  save: (s: Services, value: V) => void;
  Form: (p: { value: V; onChange: (v: V) => void; /** Host name typed for Telemachus. */ gameHost: string }) => ReactNode;
}
export type LinkSettingsSection = LinkSettings<unknown>;

/** Declare a section; the dialog keeps its value without knowing what's in it. */
export const defineLinkSettings = <V,>(section: LinkSettings<V>): LinkSettingsSection => section as unknown as LinkSettingsSection;
