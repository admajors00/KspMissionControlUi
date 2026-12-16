/**
 * How each game link is made from its settings: the only place that knows the concrete link classes. Everything else
 * gets the abstractions in types.ts. A new link is a class, a provider here, and one line in app/services.ts.
 */
import { openKrpcSession } from "../../../shared/krpc/session";
import { type KeyValueStore, readJson, writeJson } from "../lib/storage";
import { KRPC, TELEMACHUS } from "./ids";
import type { SelectionStore } from "./krpc/CraftTracker";
import { KrpcLink } from "./krpc/KrpcLink";
import { type KrpcSettings, krpcEndpoint } from "./krpc/settings";
import { TelemachusLink } from "./telemachus/TelemachusLink";
import type { LinkProvider } from "./types";

const CRAFT_KEY = "mc.krpc.craft";

export function telemachusProvider(): LinkProvider {
  return { id: TELEMACHUS, create: (hostPort) => new TelemachusLink(hostPort) };
}

export function krpcProvider(settings: () => KrpcSettings, storage: KeyValueStore): LinkProvider {
  return {
    id: KRPC,
    create(hostPort) {
      if (!settings().enabled) return null;
      const { address, port, url, gateway } = krpcEndpoint(hostPort, settings());
      return new KrpcLink({ open: () => openKrpcSession({ address, port, url: gateway ? url : undefined }), selection: savedSelection(storage) });
    },
  };
}

/** This browser's craft choice, remembered across reloads. */
export function savedSelection(storage: KeyValueStore): SelectionStore {
  return {
    load: () =>
      readJson(storage, CRAFT_KEY, (raw) => {
        const v = raw as { id?: unknown; name?: unknown } | null | undefined;
        return v && typeof v.id === "string" ? { id: v.id, name: String(v.name ?? v.id) } : null;
      }),
    save: (sel) => (sel ? writeJson(storage, CRAFT_KEY, sel) : storage.remove(CRAFT_KEY)),
  };
}
