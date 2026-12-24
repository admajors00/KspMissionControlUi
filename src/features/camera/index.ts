import { CAMERA_PREFS } from "./useCameraPrefs";
import type { FeatureModule } from "../../app/feature";
import { copyKey, defineModule } from "../../app/module";
import { definePreset } from "../../app/panel";
import { widget } from "../../core/layout/instruments";
import { jrtiSource } from "../../core/services/CameraService";
import { type CameraConfig, CameraPanel } from "./CameraFeed";
import { jrtiLinkSettings } from "./JrtiLinkSettings";

export const camera: FeatureModule = {
  id: "camera",
  savedPerCopy: [CAMERA_PREFS],
  modules: [
    defineModule<CameraConfig>({
      kind: "camera",
      title: "CAMERA",
      category: "GENERAL",
      description: "A camera feed (Telemachus, Hullcam or JRTI). Pick the camera on the feed itself; each copy remembers its own.",
      // a feed of its own unless the panel names one ("flight", "rover" share theirs across tabs)
      parseConfig: (raw, ctx) => ({ feed: typeof raw.feed === "string" ? raw.feed : `item-${copyKey(ctx)}` }),
      Render: CameraPanel,
    }),
  ],
  panels: [
    definePreset({
      type: "camera",
      title: "CAMERA",
      category: "GENERAL",
      description: "A camera feed (Telemachus, Hullcam or JRTI) with its own camera choice.",
      span: 4,
      // the feed was the panel's config before panels were made of modules
      modules: (saved) => [widget("camera", typeof saved.feed === "string" ? { feed: saved.feed } : undefined)],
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
