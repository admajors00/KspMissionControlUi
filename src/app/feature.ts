import type { ReactNode } from "react";
import type { AutoLink } from "../core/links/autoLinks";
import type { ControlScheme } from "../core/services/KeyboardControl";
import type { PanelTypeDef } from "./panel";
import type { Services } from "./services";

/**
 * A feature: a folder under src/features whose index.ts exports one of these, listed in features/index.ts. Everything
 * it adds to the app is declared here, so adding or removing a feature touches nothing else.
 */
export interface FeatureModule {
  id: string;
  /** Panel types for the layout. */
  panels?: readonly PanelTypeDef[];
  /** Sections of the LINK dialog, for an optional link. */
  linkSettings?: readonly LinkSettingsSection[];
  /** Links that switch themselves on when the game answers on them. */
  autoLinks?: (s: Services) => AutoLink[];
  /** What the armed keyboard can do. The first one listed in the app is the default. */
  controlSchemes?: (s: Services) => ControlScheme[];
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
