import { useEffect, useRef, useState } from "react";
import { DEFAULT_CAMERA, cycleCamera } from "../api/cameras";
import type { CameraZoom, FeedCamera } from "../cameras/types";
import { normaliseKey } from "../cameras/types";
import { addCustomCamera, refreshCameras, removeCustomCamera, useCameraList } from "../state/cameras";
import { useMC } from "../state/store";

const FPS_OPTIONS = [0.5, 1, 2, 4];

interface CamPrefs {
  /** Camera key ("jrti:10", "telemachus:RPMCamera-ExtCam1"). */
  sel: string;
  /** Snapshot polling rate (Telemachus). */
  fps: number;
  /** MJPEG stream size (JRTI): full render size, or JRTI's smaller preview stream for slow links. */
  size: "full" | "preview";
  /** The operator picked this camera (otherwise the monitor may move to a better feed when one appears). */
  chosen: boolean;
}

function loadPrefs(id: string, fallbackSel: string): CamPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(`mc.cam.${id}`) ?? "null");
    if (v && typeof v.sel === "string")
      return { sel: normaliseKey(v.sel), fps: FPS_OPTIONS.includes(v.fps) ? v.fps : 1, size: v.size === "preview" ? "preview" : "full", chosen: v.chosen === true };
  } catch {
    /* ignore */
  }
  return { sel: normaliseKey(fallbackSel), fps: 1, size: "full", chosen: false };
}

/**
 * Camera monitor with a source switcher. Plays any FeedCamera:
 *  - "stream" feeds (JRTI) are MJPEG: the <img> keeps itself updated at the game's frame rate;
 *  - "snapshot" feeds (Telemachus) are polled JPEGs, double-buffered (the next frame loads behind the current
 *    one) so switching and refreshing never flash black.
 *
 * `id` keeps each monitor's source, rate and size separate, so several panels can watch different feeds.
 */
export function CameraFeed(props: { id?: string; defaultCamera?: string }) {
  const id = props.id ?? "main";
  const link = useMC((s) => s.link);
  const { cameras, status, jrti, custom } = useCameraList();
  // Telemachus captures the active craft only; say so when this browser follows another craft.
  const remote = useMC((s) => s.krpcLink === "open" && !s.craft.followsActive);
  const [prefs, setPrefs] = useState<CamPrefs>(() => loadPrefs(id, props.defaultCamera ?? DEFAULT_CAMERA));
  const { sel, fps, size } = prefs;
  useEffect(() => {
    try {
      localStorage.setItem(`mc.cam.${id}`, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  }, [id, prefs]);
  const select = (key: string, chosen = true) => setPrefs((p) => ({ ...p, sel: key, chosen }));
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

      <div className="cam-switcher" role="group" aria-label="Camera source">
        <button className="cam-btn" onClick={() => select(cycleCamera(keys, sel, -1))} aria-label="Previous camera" title="Previous (←)">
          ◀
        </button>
        {cameras.length <= 6 ? (
          <div className="cam-sources">
            {cameras.map((c, i) => (
              <button
                key={c.key}
                className={`cam-btn src ${c.key === sel ? "on" : ""} ${c.source === "jrti" ? "hq" : ""}`}
                aria-pressed={c.key === sel}
                onClick={() => select(c.key)}
                title={`${c.name} (${c.type}) — key ${i + 1}`}
              >
                <b>{i + 1}</b>
                <span>{shortName(c.name)}</span>
              </button>
            ))}
          </div>
        ) : (
          <select className="cam-select" value={idx >= 0 ? sel : ""} onChange={(e) => select(e.target.value)} aria-label="Camera">
            {idx < 0 && <option value="">{sel.replace(/^\w+:/, "")}</option>}
            {cameras.map((c, i) => (
              <option key={c.key} value={c.key}>
                {i + 1}. {c.name} ({c.source === "jrti" ? "JRTI" : c.type || "TELEMACHUS"})
              </option>
            ))}
          </select>
        )}
        <button className="cam-btn" onClick={() => select(cycleCamera(keys, sel, 1))} aria-label="Next camera" title="Next (→)">
          ▶
        </button>
      </div>

      <div className="cam-tools">
        {cam?.kind === "stream" ? (
          <>
            <label className="cam-fps" title="Full render size, or JRTI's smaller preview stream for slow networks">
              SIZE
              <select value={size} onChange={(e) => setPrefs((p) => ({ ...p, size: e.target.value === "preview" ? "preview" : "full" }))}>
                <option value="full">FULL</option>
                <option value="preview">PREVIEW</option>
              </select>
            </label>
            {cam.controls && <ZoomControl cam={cam} />}
          </>
        ) : (
          <label className="cam-fps">
            FPS
            <select value={fps} onChange={(e) => setPrefs((p) => ({ ...p, fps: Number(e.target.value) }))}>
              {FPS_OPTIONS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="cam-btn" onClick={() => void refreshCameras()} title="Re-read the camera lists">
          ⟳ LIST
        </button>
        <button className="cam-btn" onClick={() => setAdding((a) => !a)} aria-expanded={adding} title="Add a Telemachus camera by name">
          + CAM
        </button>
        {isManual && (
          <button className="cam-btn warn" onClick={() => removeCustomCamera(cam!.name)} title="Remove this manually added camera">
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
            addCustomCamera(n);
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

/** JRTI MJPEG: the browser plays it; we only notice the first frame and losses (then retry). */
function StreamView(props: { cam: FeedCamera; size: "full" | "preview"; index: number; count: number }) {
  const { cam, size } = props;
  const url = (size === "preview" ? cam.previewUrl : cam.streamUrl) ?? cam.streamUrl ?? cam.snapshotUrl();
  const [state, setState] = useState<"acquiring" | "live" | "los">("acquiring");
  const [attempt, setAttempt] = useState(0);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    setState("acquiring");
    setAttempt(0);
  }, [url]);
  useEffect(
    () => () => {
      if (retry.current) clearTimeout(retry.current);
    },
    [],
  );
  const src = `${url}${url.includes("?") ? "&" : "?"}mc=${attempt}`;
  return (
    <div className="camera wide">
      <img
        key={src}
        className="hq"
        src={src}
        alt={`Camera ${cam.name}`}
        onLoad={() => setState("live")}
        onError={() => {
          // Camera closed, craft unloaded or JRTI restarting: show LOS and try again in a moment.
          setState("los");
          if (retry.current) clearTimeout(retry.current);
          retry.current = setTimeout(() => setAttempt((a) => a + 1), 2500);
        }}
        style={{ visibility: state === "live" ? "visible" : "hidden" }}
      />
      {state !== "live" && <div className="no-signal">{state === "acquiring" ? "ACQUIRING…" : "NO VIDEO"}</div>}
      <Reticle />
      <div className="cam-osd" aria-live="polite">
        {props.index >= 0 ? `CAM ${props.index + 1}/${props.count} · ` : ""}
        {cam.name.toUpperCase()} · {state === "live" ? `LIVE${size === "preview" ? " · PREVIEW" : ""}` : state === "acquiring" ? "ACQ" : "LOS"}
      </div>
    </div>
  );
}

/** Telemachus snapshots, polled and double-buffered. */
function SnapshotView(props: { cam: FeedCamera; fps: number; index: number; count: number; remote: boolean }) {
  const { cam, fps } = props;
  const [buf, setBuf] = useState<{ src: [string, string]; front: 0 | 1 }>({ src: ["", ""], front: 0 });
  const [status, setStatus] = useState<"acquiring" | "live" | "los">("acquiring");
  const errors = useRef(0);
  const requestedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef({ cam, fps });
  live.current = { cam, fps };

  const requestFrame = () => {
    timer.current = null;
    requestedAt.current = performance.now();
    setBuf((b) => {
      const back = (1 - b.front) as 0 | 1;
      const src: [string, string] = [...b.src];
      src[back] = live.current.cam.snapshotUrl(Date.now());
      return { src, front: b.front };
    });
  };
  const scheduleNext = (minDelay = 0) => {
    if (timer.current) clearTimeout(timer.current);
    const period = 1000 / live.current.fps;
    const wait = Math.max(minDelay, period - (performance.now() - requestedAt.current));
    timer.current = setTimeout(requestFrame, wait);
  };

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    errors.current = 0;
    setBuf({ src: ["", ""], front: 0 });
    setStatus("acquiring");
    requestFrame();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam.key, cam.snapshotUrl(0)]);

  const onLoad = (i: 0 | 1) => {
    if (i === buf.front && buf.src[1 - i]) return; // the front frame re-reporting; ignore
    errors.current = 0;
    setBuf((b) => ({ ...b, front: i }));
    setStatus("live");
    scheduleNext();
  };
  const onError = () => {
    // Telemachus answers 503 until the camera has rendered once, and 404 for an unknown name.
    errors.current++;
    if (errors.current >= 3) setStatus("los");
    scheduleNext(errors.current >= 3 ? 2000 : 500);
  };
  const showFrame = status === "live";
  return (
    <div className="camera">
      {([0, 1] as const).map((i) =>
        buf.src[i] ? (
          <img
            key={i}
            src={buf.src[i]}
            alt={i === buf.front ? `Camera ${cam.name}` : ""}
            aria-hidden={i !== buf.front}
            onLoad={() => onLoad(i)}
            onError={() => i !== buf.front && onError()}
            style={{ visibility: showFrame && i === buf.front ? "visible" : "hidden" }}
          />
        ) : null,
      )}
      {!showFrame && <div className="no-signal">{status === "acquiring" ? "ACQUIRING…" : "NO VIDEO"}</div>}
      <Reticle />
      {props.remote && cam.activeCraftOnly && <div className="cam-remote">TELEMACHUS CAMERAS SHOW KSP'S ACTIVE CRAFT</div>}
      <div className="cam-osd" aria-live="polite">
        {props.index >= 0 ? `CAM ${props.index + 1}/${props.count} · ` : ""}
        {cam.name.toUpperCase()} · {showFrame ? `LIVE ${fps} FPS` : status === "acquiring" ? "ACQ" : "LOS"}
      </div>
    </div>
  );
}

/** Zoom for sources with camera controls (JRTI field of view). Narrower FoV = more zoom. */
function ZoomControl({ cam }: { cam: FeedCamera }) {
  const [zoom, setZoom] = useState<CameraZoom | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setZoom(null);
    setErr(false);
    void cam.controls?.getZoom().then((z) => !cancelled && setZoom(z));
    return () => {
      cancelled = true;
    };
  }, [cam.key]);
  if (!zoom) return null;
  const step = async (factor: number) => {
    const fov = Math.max(zoom.min, Math.min(zoom.max, Math.round(zoom.fov * factor * 10) / 10));
    const r = await cam.controls?.setFov(fov);
    if (r) {
      setZoom(r);
      setErr(false);
    } else setErr(true);
  };
  return (
    <span className="cam-zoom" title={err ? "JRTI refused the change (control key required?)" : `Field of view ${zoom.fov.toFixed(0)}° (${zoom.min}–${zoom.max})`}>
      <button className="cam-btn" onClick={() => void step(1.25)} disabled={zoom.fov >= zoom.max} aria-label="Zoom out">
        −
      </button>
      <span className={`cam-zoom-val ${err ? "warn" : ""}`}>FOV {zoom.fov.toFixed(0)}°</span>
      <button className="cam-btn" onClick={() => void step(0.8)} disabled={zoom.fov <= zoom.min} aria-label="Zoom in">
        +
      </button>
    </span>
  );
}

function Reticle() {
  return (
    <svg className="reticle" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <g stroke="rgba(51,255,102,0.6)" strokeWidth="1" fill="none" vectorEffect="non-scaling-stroke">
        <path d="M50 40 V46 M50 54 V60 M40 50 H46 M54 50 H60" vectorEffect="non-scaling-stroke" />
        <path d="M6 14 V6 H14 M86 6 H94 V14 M94 86 V94 H86 M14 94 H6 V86" vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}

/** Button label: drop the prefixes Telemachus adds ("RPMCamera-ExtCam1" → "ExtCam1", "TelemachusFlightCamera" → "Flight"). */
export function shortName(n: string): string {
  const s = n.replace(/^RPMCamera-/i, "").replace(/^Telemachus/, "").replace(/Camera$/, "") || n;
  return s.length > 12 ? s.slice(0, 11) + "…" : s;
}
