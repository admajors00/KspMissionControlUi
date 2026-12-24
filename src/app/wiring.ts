import { DEFAULT_CONFIG } from "../core/layout/defaults";
import { orphanCopyKeys, panelIds } from "../core/layout/prune";
import type { EventBus } from "../core/lib/events";
import { TELEMACHUS } from "../core/links/ids";
import { AutoLinks } from "../core/services/AutoLinks";
import type { AppEvents } from "../core/services/events";
import type { FeatureModule } from "./feature";
import type { Services } from "./services";

/** What one service's news means to another. Every reaction that crosses services is here. */
function wireEvents(s: Services, autoLinks: AutoLinks): (() => void)[] {
  const on: EventBus<AppEvents>["on"] = (type, listener) => s.events.on(type, listener);
  return [
    on("role.changed", ({ role, mayCommand }) => {
      // Disarm first: letting go of the craft sends commands, which the gate would refuse.
      if (!mayCommand) s.keyboard.disarm();
      s.gate.set(role, mayCommand);
    }),
    // every part switch goes into the mission log (and the debrief)
    on("part.action", ({ text, board, part }) => s.ops.send({ t: "action", text, system: board, part, craft: s.session.craftName() })),
    // the game came up: see which other links answer now
    on("link.state", ({ id, state }) => {
      if (id === TELEMACHUS && state === "open") void autoLinks.check();
    }),
  ];
}

/**
 * Forget the per-copy settings of panels this browser's layout no longer has. Only with a layout of its own: one that
 * follows the default may yet be sent a default with more panels by the dev server. Panels of the bundled default
 * keep theirs, for going back to it.
 */
function pruneCopies(s: Services, features: readonly FeatureModule[]) {
  const { mine, base } = s.layout.store.getState();
  if (!mine) return;
  const live = new Set([...panelIds(mine), ...panelIds(base), ...panelIds(DEFAULT_CONFIG.tabs)]);
  for (const key of orphanCopyKeys(s.storage.keys(), features.flatMap((f) => f.savedPerCopy ?? []), live)) s.storage.remove(key);
}

/** Connect everything. Returns the function that stops it again; the app can be started more than once. */
export function startApp(s: Services, features: readonly FeatureModule[]): () => void {
  const autoLinks = new AutoLinks(() => features.flatMap((f) => f.autoLinks?.(s) ?? []));
  for (const scheme of features.flatMap((f) => f.controlSchemes?.(s) ?? [])) s.keyboard.register(scheme);
  const stops = [...wireEvents(s, autoLinks), ...features.flatMap((f) => f.start?.(s) ?? [])];
  s.session.connect();
  stops.push(s.ops.start());
  void autoLinks.check();
  void s.layout.loadServerDefault();
  pruneCopies(s, features);
  return () => {
    s.keyboard.disarm();
    for (const stop of stops) stop();
    s.session.disconnect();
  };
}
