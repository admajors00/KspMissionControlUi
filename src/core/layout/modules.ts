/**
 * A panel's contents as data: a list of modules drawn one above the other. A module is a module type (`kind`, declared
 * by a feature with defineModule) plus its settings. Pure functions only (unit tested in modules.test.ts).
 *
 * A panel item keeps its list in `config.modules`. Without one, its preset (the panel type) builds the list from the
 * rest of the saved config, so layouts saved before modules existed still draw the same.
 */

type Config = Record<string, unknown>;

export interface ModuleSpec {
  /** Unique within its panel. */
  id: string;
  /** A module type registered by a feature. Saved in layouts: never rename one. */
  kind: string;
  /** A heading drawn above the module; absent = none. */
  title?: string;
  /** The module type's own settings. */
  config?: Config;
}

/** A module as a preset describes it: the id is given when the list is built. */
export type ModuleInit = Omit<ModuleSpec, "id"> & { id?: string };

const isObject = (v: unknown): v is Config => !!v && typeof v === "object" && !Array.isArray(v);

/** Give every module an id, keeping the ones it has when they're unique. */
export function withIds(mods: readonly ModuleInit[]): ModuleSpec[] {
  const taken = new Set<string>();
  return mods.map((m) => {
    const id = m.id && !taken.has(m.id) ? m.id : nextId(taken);
    taken.add(id);
    return { ...m, id };
  });
}

function nextId(taken: ReadonlySet<string>): string {
  let i = 0;
  while (taken.has(`m${i}`)) i++;
  return `m${i}`;
}

/** An id no module in the list has. */
export function newModuleId(mods: readonly ModuleSpec[]): string {
  return nextId(new Set(mods.map((m) => m.id)));
}

/** The usable modules of a saved list; null when there is no list (the panel follows its preset). */
export function sanitizeModules(raw: unknown): ModuleSpec[] | null {
  if (!Array.isArray(raw)) return null;
  const ok = raw.filter((m): m is Config => isObject(m) && typeof m.kind === "string" && m.kind !== "");
  return withIds(
    ok.map((m) => ({
      id: typeof m.id === "string" ? m.id : undefined,
      kind: m.kind as string,
      ...(typeof m.title === "string" && m.title ? { title: m.title } : {}),
      ...(isObject(m.config) ? { config: m.config } : {}),
    })),
  );
}

/** A panel's modules: its own list, else what its preset builds from the rest of its config. */
export function modulesOf(config: Config | undefined, preset: (saved: Config) => readonly ModuleInit[]): ModuleSpec[] {
  return sanitizeModules(config?.modules) ?? withIds(preset(config ?? {}));
}

/** The config to save for a new module list: the old settings stay, so RESET can go back to them. */
export function withModules(config: Config | undefined, modules: readonly ModuleSpec[]): Config {
  return { ...config, modules };
}

/** The config without its module list: the panel follows its preset again. */
export function withoutModules(config: Config | undefined): Config | undefined {
  if (!config) return undefined;
  const { modules: _, ...rest } = config;
  return Object.keys(rest).length ? rest : undefined;
}

// ---------- list edits ----------

export function moveModule(mods: readonly ModuleSpec[], id: string, by: number): ModuleSpec[] {
  const i = mods.findIndex((m) => m.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= mods.length) return [...mods];
  const out = [...mods];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

export function removeModule(mods: readonly ModuleSpec[], id: string): ModuleSpec[] {
  return mods.filter((m) => m.id !== id);
}

/** Change a module's title or merge into its config. An empty title removes the heading. */
export function updateModule(mods: readonly ModuleSpec[], id: string, patch: { title?: string; config?: Config }): ModuleSpec[] {
  return mods.map((m) => {
    if (m.id !== id) return m;
    const next: ModuleSpec = { ...m };
    if ("title" in patch) {
      if (patch.title) next.title = patch.title;
      else delete next.title;
    }
    if (patch.config) next.config = { ...m.config, ...patch.config };
    return next;
  });
}

export function addModule(mods: readonly ModuleSpec[], kind: string, config?: Config): { mods: ModuleSpec[]; id: string } {
  const id = newModuleId(mods);
  return { mods: [...mods, { id, kind, ...(config ? { config } : {}) }], id };
}

/** Do two lists hold the same modules? (Settings objects compared by value.) */
export function sameModules(a: readonly ModuleSpec[], b: readonly ModuleSpec[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
