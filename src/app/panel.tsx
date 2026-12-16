import { type ReactNode, useMemo } from "react";
import type { PanelItem } from "../../shared/config/model";

/** What a panel type is to the layout: how it's listed, sized, drawn and configured. */

export const CATEGORIES = ["GENERAL", "FLIGHT", "PROPULSION", "GUIDANCE", "TRAJECTORY", "SYSTEMS", "COMMS", "SURFACE", "MISSION OPS", "SIMSUP"] as const;
export type Category = (typeof CATEGORIES)[number];

/** Something a panel can't work without; the layout shows why it's missing instead of the panel (layout/gates.tsx). */
export type Requirement = "ops" | "simsup";

type Config = Record<string, unknown>;

export interface PanelProps<C> {
  item: PanelItem;
  config: C;
}

export interface SettingsProps<C> {
  config: C;
  /** Merge into the item's config. */
  setConfig: (patch: Partial<C>) => void;
}

/** A panel type's own full-screen editor (the data panels' field list), opened from its settings dialog. */
export interface EditorProps<C> {
  title: string;
  config: C;
  onSave: (next: { title: string; config: C }) => void;
  onCancel: () => void;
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
  requires?: readonly Requirement[];
  /** A line of help in the settings dialog. */
  settingsNote?: string;
}

export interface PanelSpec<C> extends PanelInfo {
  /** The panel's contents; the layout draws the frame, title plate and edit tools around it. */
  Panel: (p: PanelProps<C>) => ReactNode;
  /** Settings for a new panel of this type. */
  defaultConfig?: () => C;
  /** Check saved settings. They come from files and older versions, so anything may be missing or wrong. */
  parseConfig?: (raw: Config, item: PanelItem) => C;
  /** The title, when it depends on the settings (switchboards). */
  titleOf?: (config: C) => string;
  Settings?: (p: SettingsProps<C>) => ReactNode;
  editor?: { label: string; Dialog: (p: EditorProps<C>) => ReactNode };
}

/** A panel type as the layout uses it: the same for every type, whatever its settings look like. */
export interface PanelTypeDef extends PanelInfo {
  defaultConfig?: () => Config;
  titleOf?: (item: PanelItem) => string;
  Render: (p: { item: PanelItem }) => ReactNode;
  Settings?: (p: { item: PanelItem; setConfig: (patch: Config) => void }) => ReactNode;
  editor?: { label: string; Dialog: (p: { item: PanelItem; title: string; onSave: (next: { title: string; config: Config }) => void; onCancel: () => void }) => ReactNode };
}

/** Declare a panel type. `C` is its settings, checked by `parseConfig` in one place. */
export function definePanel<C extends object = Config>(spec: PanelSpec<C>): PanelTypeDef {
  const { Panel, Settings, editor, defaultConfig, parseConfig, titleOf, ...info } = spec;
  const parse = (item: PanelItem) => (parseConfig ? parseConfig(item.config ?? {}, item) : ((item.config ?? {}) as C));
  const useConfig = (item: PanelItem) => useMemo(() => parse(item), [item]);
  const Dialog = editor?.Dialog;
  return {
    ...info,
    defaultConfig: defaultConfig as (() => Config) | undefined,
    titleOf: titleOf && ((item) => titleOf(parse(item))),
    Render: function PanelRender({ item }) {
      return <Panel item={item} config={useConfig(item)} />;
    },
    Settings:
      Settings &&
      function PanelSettings({ item, setConfig }) {
        return <Settings config={useConfig(item)} setConfig={setConfig as (patch: Partial<C>) => void} />;
      },
    editor: Dialog && {
      label: editor.label,
      Dialog: function PanelEditor({ item, title, onSave, onCancel }) {
        return <Dialog title={title} config={useConfig(item)} onSave={({ title, config }) => onSave({ title, config: config as Config })} onCancel={onCancel} />;
      },
    },
  };
}
