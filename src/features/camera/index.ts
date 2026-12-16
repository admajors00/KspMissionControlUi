import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { jrtiSource } from "../../core/services/CameraService";
import { type CameraConfig, CameraPanel } from "./CameraFeed";
import { jrtiLinkSettings } from "./JrtiLinkSettings";

export const camera: FeatureModule = {
  id: "camera",
  panels: [
    definePanel<CameraConfig>({
      type: "camera",
      title: "CAMERA",
      category: "GENERAL",
      description: "A camera feed (Telemachus, Hullcam or JRTI) with its own camera choice.",
      span: 4,
      parseConfig: (raw, item) => ({ feed: typeof raw.feed === "string" ? raw.feed : `item-${item.id}` }),
      Panel: CameraPanel,
      settingsNote: "PICK THE CAMERA ON THE PANEL ITSELF; EACH CAMERA PANEL REMEMBERS ITS OWN CHOICE.",
    }),
  ],
  linkSettings: [jrtiLinkSettings],
  autoLinks: ({ cameras, session }) => {
    const saved = cameras.jrti.get();
    return [
      {
        auto: saved.auto,
        enabled: saved.enabled,
        working: saved.enabled && !!cameras.store.getState().bySource.jrti?.ok,
        probe: () =>
          jrtiSource(saved, session.store.getState().hostPort)
            .list(AbortSignal.timeout(3000))
            .then((r) => r.ok, () => false),
        setEnabled: (enabled) => cameras.setJrti({ ...cameras.jrti.get(), enabled }),
      },
    ];
  },
};
