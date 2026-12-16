import { defineLinkSettings } from "../../app/feature";
import { DEFAULT_JRTI } from "../../core/services/CameraService";
import { LinkFields, type LinkValue, stillAuto } from "../../widgets/LinkFields";

function JrtiForm(props: { value: LinkValue; onChange: (v: LinkValue) => void; gameHost: string }) {
  return (
    <LinkFields {...props} title="JRTI — LIVE HULLCAM VIDEO (JUST READ THE INSTRUCTIONS MOD)" hostLabel="JRTI HOST" portLabel="PORT" defaultPort={DEFAULT_JRTI.port}>
      <p className="dim" style={{ margin: 0, fontSize: 12, lineHeight: 1.4 }}>
        STREAMS HULLCAM VDS CAMERAS ON EVERY LOADED CRAFT AS LIVE VIDEO (DEFAULT 1280×720, UP TO 30 FPS — SET IN JRTI'S SETTINGS, CTRL+ALT+F8).
        TURN ON "AUTO-STREAM NEW CAMERAS" THERE, OR OPEN CAMERAS WITH CTRL+ALT+F7. CAMERA MONITORS LIST JRTI FEEDS FIRST.
      </p>
    </LinkFields>
  );
}

export const jrtiLinkSettings = defineLinkSettings<LinkValue>({
  id: "jrti",
  load({ cameras }) {
    const { enabled, host, port } = cameras.jrti.get();
    return { enabled, host, port: String(port) };
  },
  save({ cameras }, v) {
    cameras.setJrti({ enabled: v.enabled, host: v.host.trim(), port: Number(v.port) || DEFAULT_JRTI.port, auto: stillAuto(cameras.jrti.get(), v) });
  },
  Form: JrtiForm,
});
