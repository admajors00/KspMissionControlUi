import { useEffect, useState } from "react";
import { useLinkState, useServices, useSession } from "../../app/hooks";
import { cycleCamera } from "../../core/api/cameras";
import type { FeedCamera } from "../../core/cameras/types";
import { KRPC, TELEMACHUS } from "../../core/links/ids";
import { linkState } from "../../core/services/GameSession";
import { FPS_OPTIONS } from "./cameraPrefs";
import { CameraSwitcher } from "./CameraSwitcher";
import { SnapshotView } from "./SnapshotView";
import { StreamView } from "./StreamView";
import { useCameraList } from "./useCameraList";
import { useCameraPrefs } from "./useCameraPrefs";
import { ZoomControl } from "./ZoomControl";

export interface CameraConfig {
  /** Names this monitor's saved camera choice. */
  feed: string;
}

export function CameraPanel({ config }: { config: CameraConfig }) {
  return <CameraFeed id={config.feed} />;
}

/**
 * Camera monitor with a source switcher. Plays any FeedCamera:
 *  - "stream" feeds (JRTI) are MJPEG: the <img> keeps itself updated at the game's frame rate;
 *  - "snapshot" feeds (Telemachus) are polled JPEGs, double-buffered (the next frame loads behind the current
 *    one) so switching and refreshing never flash black.
 *
 * `id` keeps each monitor's source, rate and size separate, so several panels can watch different feeds.
 */
function CameraFeed({ id }: { id: string }) {
  const { cameras: service } = useServices();
  const link = useLinkState(TELEMACHUS);
  const { cameras, status, jrti, custom } = useCameraList();
  // Telemachus captures the active craft only; say so when this browser follows another craft.
  const remote = useSession((s) => linkState(s, KRPC) === "open" && !s.craft.followsActive);
  const [prefs, setPrefs] = useCameraPrefs(id);
  const { sel, fps, size } = prefs;
  const select = (key: string, chosen = true) => setPrefs({ sel: key, chosen });
  const keys = cameras.map((c) => c.key);
  const idx = keys.indexOf(sel);
  const cam: FeedCamera | undefined = cameras[idx];

  // If the selected camera is gone from a list its source actually reported, move to the first camera.
  const selSource = sel.split(":")[0] as "jrti" | "telemachus";
  const sourceAnswered = status[selSource]?.ok === true;
  useEffect(() => {
    const manual = custom.some((n) => `telemachus:${n}` === sel);
    if (keys.length && idx < 0 && !manual && (sourceAnswered || (selSource === "jrti" && !jrti.enabled))) select(keys[0], false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceAnswered, keys.join("|"), jrti.enabled]);

  // A monitor nobody has pointed anywhere yet moves to the first live-video camera when JRTI has one.
  const firstStream = cameras.find((c) => c.kind === "stream")?.key;
  useEffect(() => {
    if (!prefs.chosen && firstStream && cam?.kind !== "stream") select(firstStream, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstStream, prefs.chosen]);

  const reachable = cam?.source === "jrti" ? true : link === "open";
  const isManual = !!cam?.manual;

  // ---------- switcher UI ----------
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "SELECT") return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      select(cycleCamera(keys, sel, e.key === "ArrowRight" ? 1 : -1));
    } else if (/^[1-9]$/.test(e.key) && keys[Number(e.key) - 1]) {
      select(keys[Number(e.key) - 1]);
    }
  };

  const jrtiStatus = status.jrti;
  const tmStatus = status.telemachus;
  return (
    <div className="panel-body cam-feed" tabIndex={0} onKeyDown={onKey} aria-label="Camera monitor: arrow keys or 1–9 switch source">
      {cam && reachable ? (
        cam.kind === "stream" ? (
          <StreamView cam={cam} size={size} index={idx} count={keys.length} />
        ) : (
          <SnapshotView cam={cam} fps={fps} index={idx} count={keys.length} remote={remote} />
        )
      ) : (
        <div className="camera">
          <div className="no-signal">NO VIDEO</div>
        </div>
      )}

      <CameraSwitcher cameras={cameras} selected={sel} onSelect={select} />

      <div className="cam-tools">
        {cam?.kind === "stream" ? (
          <>
            <label className="cam-fps" title="Full render size, or JRTI's smaller preview stream for slow networks">
              SIZE
              <select value={size} onChange={(e) => setPrefs({ size: e.target.value === "preview" ? "preview" : "full" })}>
                <option value="full">FULL</option>
                <option value="preview">PREVIEW</option>
              </select>
            </label>
            {cam.controls && <ZoomControl cam={cam} />}
          </>
        ) : (
          <label className="cam-fps">
            FPS
            <select value={fps} onChange={(e) => setPrefs({ fps: Number(e.target.value) })}>
              {FPS_OPTIONS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="cam-btn" onClick={() => void service.refresh()} title="Re-read the camera lists">
          ⟳ LIST
        </button>
        <button className="cam-btn" onClick={() => setAdding((a) => !a)} aria-expanded={adding} title="Add a Telemachus camera by name">
          + CAM
        </button>
        {isManual && (
          <button className="cam-btn warn" onClick={() => service.removeCustom(cam!.name)} title="Remove this manually added camera">
            ✕ REMOVE
          </button>
        )}
      </div>
      {adding && (
        <form
          className="cam-add"
          onSubmit={(e) => {
            e.preventDefault();
            const n = newName.trim();
            if (!n) return;
            service.addCustom(n);
            select(`telemachus:${n}`);
            setNewName("");
            setAdding(false);
          }}
        >
          <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="CAMERA NAME e.g. RPMCamera-ExtCam3" aria-label="Camera name" spellCheck={false} />
          <button className="pb amber-face" type="submit">
            ADD
          </button>
        </form>
      )}
      {cameras.length === 0 && <p className="dim cam-hint">NO CAMERAS ON THIS CRAFT.</p>}
      {jrti.enabled && jrtiStatus && !jrtiStatus.ok && (
        <p className="dim cam-hint">{jrtiStatus.error ?? "JRTI NOT REACHABLE"} — IS JRTI INSTALLED AND A FLIGHT LOADED? (LINK → JRTI)</p>
      )}
      {jrti.enabled && jrtiStatus?.ok && jrtiStatus.cameras.length === 0 && (
        <p className="dim cam-hint">JRTI HAS NO OPEN CAMERAS: OPEN THEM IN KSP (CTRL+ALT+F7), OR TURN ON AUTO-STREAM NEW CAMERAS IN JRTI'S SETTINGS (CTRL+ALT+F8).</p>
      )}
      {link === "open" && tmStatus && !tmStatus.ok && !jrti.enabled && (
        <p className="dim cam-hint">
          CAMERA LIST NOT READABLE FROM THIS ORIGIN. ADD HULL CAM NAMES WITH + CAM, OR ADD THIS PAGE TO ALLOWED_ORIGINS IN TELEMACHUS config.xml.
        </p>
      )}
    </div>
  );
}
