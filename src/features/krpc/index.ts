import type { FeatureModule } from "../../app/feature";
import { probeWebSocket } from "../../core/links/autoLinks";
import { KRPC } from "../../core/links/ids";
import { krpcEndpoint } from "../../core/links/krpc/settings";
import { krpcLinkSettings } from "./KrpcLinkSettings";

/** The kRPC link: its settings, and switching itself on when the game answers. */
export const krpc: FeatureModule = {
  id: "krpc",
  linkSettings: [krpcLinkSettings],
  autoLinks: ({ session, krpcSettings }) => {
    const saved = krpcSettings.get();
    return [
      {
        auto: saved.auto,
        enabled: saved.enabled,
        working: saved.enabled && session.isOpen(KRPC),
        probe: () => probeWebSocket(krpcEndpoint(session.store.getState().hostPort, saved).url),
        setEnabled: (enabled) => {
          krpcSettings.set({ ...krpcSettings.get(), enabled });
          session.connect();
        },
      },
    ];
  },
};
