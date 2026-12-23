import { type ReactNode, useMemo } from "react";
import type { ModuleSpec } from "../core/layout/modules";
import type { Category, Requirement, SettingsProps } from "./panel";

/** What a module type is to the layout: how it's listed in the module picker, drawn and configured. */

type Config = Record<string, unknown>;

/** Where a module sits, for modules that keep state of their own per copy (a camera's chosen feed). */
export interface ModuleContext {
  itemId: string;
  moduleId: string;
}

export interface ModuleProps<C> {
  config: C;
  ctx: ModuleContext;
}

interface ModuleInfo {
  /** Saved in layouts: never rename one. */
  kind: string;
  title: string;
  category: Category;
  description: string;
  /** Something it can't work without; the layout shows why it's missing instead of the module. */
  requires?: readonly Requirement[];
}

export interface ModuleSpecOf<C> extends ModuleInfo {
  Render: (p: ModuleProps<C>) => ReactNode;
  /** Settings for a module added from the picker. */
  defaultConfig?: () => C;
  /** Check saved settings. They come from files and older versions, so anything may be missing or wrong. */
  parseConfig?: (raw: Config, ctx: ModuleContext) => C;
  /** Drawn inside the panel settings dialog when the module is opened. */
  Settings?: (p: SettingsProps<C>) => ReactNode;
}

/** A module type as the layout uses it: the same for every kind, whatever its settings look like. */
export interface ModuleTypeDef extends ModuleInfo {
  defaultConfig?: () => Config;
  /** The module's settings as its type reads them (for presets that look inside, such as a switchboard's title). */
  read: (module: ModuleSpec, itemId: string) => unknown;
  Render: (p: { module: ModuleSpec; itemId: string }) => ReactNode;
  Settings?: (p: { module: ModuleSpec; itemId: string; setConfig: (patch: Config) => void }) => ReactNode;
}

/** Declare a module type. `C` is its settings, checked by `parseConfig` in one place. */
export function defineModule<C extends object = Config>(spec: ModuleSpecOf<C>): ModuleTypeDef {
  const { Render, Settings, defaultConfig, parseConfig, ...info } = spec;
  const parse = (module: ModuleSpec, itemId: string): C => {
    const raw = module.config ?? {};
    return parseConfig ? parseConfig(raw, { itemId, moduleId: module.id }) : (raw as C);
  };
  const useConfig = (module: ModuleSpec, itemId: string) => useMemo(() => parse(module, itemId), [module, itemId]);
  return {
    ...info,
    defaultConfig: defaultConfig as (() => Config) | undefined,
    read: parse,
    Render: function ModuleRender({ module, itemId }) {
      return <Render config={useConfig(module, itemId)} ctx={{ itemId, moduleId: module.id }} />;
    },
    Settings:
      Settings &&
      function ModuleSettings({ module, itemId, setConfig }) {
        return <Settings config={useConfig(module, itemId)} setConfig={setConfig as (patch: Partial<C>) => void} />;
      },
  };
}

/**
 * A key for state a module keeps per copy (a map's view, a camera's feed). The first module of a panel keeps the
 * panel's own id, so what was saved before panels were made of modules carries over.
 */
export const copyKey = (ctx: ModuleContext): string => (ctx.moduleId === "m0" ? ctx.itemId : `${ctx.itemId}:${ctx.moduleId}`);
