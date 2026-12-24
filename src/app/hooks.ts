import { useCallback, useEffect, useState } from "react";
import { useStore } from "zustand";
import { useShallow } from "zustand/react/shallow";
import type { TabDef } from "../../shared/config/model";
import type { Difficulty, PublicState } from "../../shared/ops/protocol";
import { type Role, type RoleDef, type RolePerms, permsOf } from "../../shared/ops/roles";
import { K } from "../core/api/keys";
import { modForCommand, modInstalled, modTitle } from "../core/api/mods";
import { type TelemetryValue, asNumber } from "../core/api/protocol";
import { type LayoutState, tabsOf } from "../core/layout/LayoutStore";
import { readJson, writeJson } from "../core/lib/storage";
import type { LinkState } from "../core/links/types";
import { TELEMACHUS } from "../core/links/ids";
import type { ApiEntry } from "../core/services/ApiCatalog";
import { type SessionState, anyLinkOpen, linkState } from "../core/services/GameSession";
import type { KeyboardState } from "../core/services/KeyboardControl";
import { type OpsState, myRole, roleTable } from "../core/services/OpsClient";
import type { PartsState } from "../core/services/PartsService";
import type { TelemetryState } from "../core/services/TelemetryCache";
import { useServices } from "./ServicesProvider";

export { useService, useServices } from "./ServicesProvider";

/**
 * The hooks panels are made of. Those that take a selector must get a stable value from it: return a constant, not a
 * new [] or {}, when there is nothing (a new object each time renders forever).
 */

// ---------- telemetry ----------

/** Stream keys while the component is on screen; their latest values, in the same order. */
export function useTelemetry(keys: readonly string[], opts: { chart?: boolean } = {}): (TelemetryValue | undefined)[] {
  const { session, history, telemetry } = useServices();
  const { chart } = opts;
  const sig = keys.join("|");
  useEffect(() => {
    if (chart) history.track(...keys);
    return session.subscribe(keys);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, history, sig, chart]);
  return useStore(
    telemetry.store,
    useShallow((s) => keys.map((k) => s.values[k])),
  );
}

/** Stream keys by name: `const { alt, body } = useNamedTelemetry({ alt: K.altitude, body: K.body })`. */
export function useNamedTelemetry<N extends string>(keys: Record<N, string>, opts?: { chart?: boolean }): Record<N, TelemetryValue | undefined> {
  const names = Object.keys(keys) as N[];
  const vals = useTelemetry(names.map((n) => keys[n]), opts);
  return Object.fromEntries(names.map((n, i) => [n, vals[i]])) as Record<N, TelemetryValue | undefined>;
}

/** Like useNamedTelemetry, for numbers: anything that isn't one is undefined. */
export function useNumbers<N extends string>(keys: Record<N, string>, opts?: { chart?: boolean }): Record<N, number | undefined> {
  const vals = useNamedTelemetry(keys, opts);
  return Object.fromEntries(Object.entries<TelemetryValue | undefined>(vals).map(([n, v]) => [n, asNumber(v)])) as Record<N, number | undefined>;
}

/** The whole telemetry state, for link diagnostics. Panels want useTelemetry. */
export function useTelemetryState<T>(select: (s: TelemetryState) => T): T {
  return useStore(useServices().telemetry.store, select);
}

// ---------- links and commands ----------

export function useSession<T>(select: (s: SessionState) => T): T {
  return useStore(useServices().session.store, select);
}
/** One link's state; "idle" while it's switched off. */
export function useLinkState(id: string): LinkState {
  return useSession((s) => linkState(s, id));
}

/**
 * Settings of one copy of a module (a map's centre, a monitor's camera) kept in this browser under `key`: read
 * once, checked with `parse`, and saved on every change. Changes are merged into what's there.
 */
export function useSavedPrefs<T extends object>(key: string, parse: (raw: unknown) => T): [T, (change: Partial<T>) => void] {
  const { storage } = useServices();
  const [prefs, setPrefs] = useState<T>(() => readJson(storage, key, parse));
  const change = useCallback(
    (p: Partial<T>) =>
      setPrefs((cur) => {
        const next = { ...cur, ...p };
        writeJson(storage, key, next);
        return next;
      }),
    [storage, key],
  );
  return [prefs, change];
}

/** Is this mod reported in Telemachus's `a.mods`? False until Telemachus has said (see core/api/mods.ts). */
export function useModInstalled(mod: string): boolean {
  return useTelemetryState((s) => modInstalled(s.values[K.mods], mod));
}

/**
 * Why a command can't be sent because the mod it needs is missing ("NEEDS MECHJEB"), or undefined. For controls
 * whose command is the user's choice, such as a custom button set to `mj.prograde`.
 */
export function useMissingMod(): (command: string) => string | undefined {
  const mods = useTelemetryState((s) => s.values[K.mods]);
  return useCallback(
    (command: string) => {
      const mod = modForCommand(command);
      return mod && !modInstalled(mods, mod) ? `NEEDS ${modTitle(mod)}` : undefined;
    },
    [mods],
  );
}

/** Can the craft hear us? `code` is Telemachus's p.paused (0 = flight signal good); canCommand also asks the role. */
export function useSignal(): { code: number; linkOk: boolean; canCommand: boolean } {
  const linkOk = useSession(anyLinkOpen);
  const code = asNumber(useTelemetryState((s) => s.values[K.paused])) ?? 5;
  const roleOk = useRoleMayCommand();
  return { code, linkOk, canCommand: linkOk && code === 0 && roleOk };
}
/** May this browser's role command the craft (signal or not)? */
export function useRoleMayCommand(): boolean {
  return useStore(useServices().gate.store, (s) => s.command);
}

/** Uplink a command, e.g. `send(CMD.stage)`. Logged, and refused when the role may not command. */
export function useSend(): (command: string) => Promise<boolean> {
  return useServices().commands.send;
}

export function useKeyboard<T>(select: (s: KeyboardState) => T): T {
  return useStore(useServices().keyboard.store, select);
}

// ---------- parts (kRPC) ----------

/** The followed craft's parts. They are only read while something on screen calls usePartsPolling. */
export function useParts<T>(select: (s: PartsState) => T): T {
  return useStore(useServices().parts.store, select);
}
export function usePartsPolling() {
  const { parts } = useServices();
  useEffect(() => parts.watch(), [parts]);
}

// ---------- Telemachus's key list ----------

const NO_ENTRIES: ApiEntry[] = [];

/** Telemachus's own list of keys and actions, loaded the first time it's needed on a connection. */
export function useApiCatalog(): ApiEntry[] {
  const { catalog } = useServices();
  const link = useLinkState(TELEMACHUS);
  const gen = useSession((s) => s.gen);
  useEffect(() => void catalog.ensure(), [catalog, link, gen]);
  return useStore(catalog.store, (s) => s.entries) ?? NO_ENTRIES;
}

// ---------- mission ops ----------

export function useOps<T>(select: (s: OpsState) => T): T {
  return useStore(useServices().ops.store, select);
}
/** The mission everyone shares. Only for panels that `requires: ["ops"]`, which aren't drawn without it. */
export function useMission(): PublicState {
  const pub = useOps((s) => s.pub);
  if (!pub) throw new Error("No mission ops hub");
  return pub;
}
/** This browser's role; undefined with no hub or before joining. */
export function useMyRole(): Role | undefined {
  return useOps(myRole);
}
/** The live role table (the hub's), or the default config's with no hub. */
export function useRoles(): RoleDef[] {
  return useOps(roleTable);
}
/** This browser's permissions, or null with no role (solo play: no restrictions). */
export function useMyPerms(): RolePerms | null {
  const role = useMyRole();
  const roles = useRoles();
  return role === undefined ? null : permsOf(roles, role);
}
/** The mission difficulty (EASY without a hub). */
export function useDifficulty(): Difficulty {
  return useOps((s) => s.pub?.difficulty ?? "easy");
}

// ---------- layout ----------

export function useLayout<T>(select: (s: LayoutState) => T): T {
  return useStore(useServices().layout.store, select);
}
/** The tabs in use (this browser's own, else the default). */
export function useTabs(): TabDef[] {
  return useLayout(tabsOf);
}
