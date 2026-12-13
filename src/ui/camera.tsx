import { useEffect, useRef, useState } from "react";
import { DEFAULT_CAMERA, cycleCamera, snapshotUrl } from "../api/cameras";
import { endpoints } from "../api/TelemachusClient";
import { addCustomCamera, refreshCameras, removeCustomCamera, useCameraList } from "../state/cameras";
import { useMC } from "../state/store";

const FPS_OPTIONS = [0.5, 1, 2, 4];

interface CamPrefs {
  sel: string;
  fps: number;
}

function loadPrefs(id: string, fallbackSel: string): CamPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(`mc.cam.${id}`) ?? "null");
    if (v && typeof v.sel === "string") return { sel: v.sel, fps: FPS_OPTIONS.includes(v.fps) ? v.fps : 1 };
  } catch {
    /* ignore */
  }
  return { sel: fallbackSel, fps: 1 };
}

/**
 * Camera monitor with a source switcher. Frames are `/telemachus/cameras/<name>` JPEG snapshots, double-buffered
 * (the next frame loads behind the current one) so switching and refreshing never flash black.
 *
 * `id` keeps each monitor's source and frame rate separate, so several camera panels can watch different feeds.
 */
export function CameraFeed(props: { id?: string; defaultCamera?: string }) {
  const id = props.id ?? "main";
  const hostPort = useMC((s) => s.hostPort);
  const link = useMC((s) => s.link);
  const http = endpoints(hostPort).http;
  const { cameras, fromServer, custom } = useCameraList();
  // Telemachus captures cameras on the active craft only; say so when this browser follows another craft.
  const remote = useMC((s) => s.krpcLink === "open" && !s.craft.followsActive);
  const [prefs, setPrefs] = useState<CamPrefs>(() => loadPrefs(id, props.defaultCamera ?? DEFAULT_CAMERA));
  const { sel, fps } = prefs;
  useEffect(() => {
    try {
      localStorage.setItem(`mc.cam.${id}`, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  }, [id, prefs]);
  const select = (name: string) => setPrefs((p) => ({ ...p, sel: name }));
  const names = cameras.map((c) => c.name);
  const idx = names.indexOf(sel);

  // If the selected camera disappears from a list Telemachus actually reported, fall back to the first one.
  useEffect(() => {
    if (fromServer && names.length && idx < 0 && !custom.includes(sel)) select(names[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromServer, names.join("|")]);

  // ---------- double-buffered frame loop ----------
  const [buf, setBuf] = useState<{ src: [string, string]; front: 0 | 1 }>({ src: ["", ""], front: 0 });
  const [status, setStatus] = useState<"acquiring" | "live" | "los">("acquiring");
  const errors = useRef(0);
  const requestedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef({ http, sel, fps });
  live.current = { http, sel, fps };

  const requestFrame = () => {
    timer.current = null;
    requestedAt.current = performance.now();
    const { http: h, sel: s } = live.current;
    setBuf((b) => {
      const back = (1 - b.front) as 0 | 1;
      const src: [string, string] = [...b.src];
      src[back] = snapshotUrl(h, s, Date.now());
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
    if (link === "open") requestFrame();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, http, link]);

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

  // ---------- switcher UI ----------
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const isManual = custom.includes(sel) && !(fromServer && cameras.some((c) => c.name === sel && c.type !== "manual"));
  const onKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === "INPUT" || (e.target as HTMLElement).tagName === "SELECT") return;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      select(cycleCamera(names, sel, e.key === "ArrowRight" ? 1 : -1));
    } else if (/^[1-9]$/.test(e.key) && names[Number(e.key) - 1]) {
      select(names[Number(e.key) - 1]);
    }
  };
  const showFrame = link === "open" && status === "live";

  return (
    <div className="panel-body cam-feed" tabIndex={0} onKeyDown={onKey} aria-label="Camera monitor: arrow keys or 1–9 switch source">
      <div className="camera">
        {([0, 1] as const).map((i) =>
          buf.src[i] && link === "open" ? (
            <img
              key={i}
              src={buf.src[i]}
              alt={i === buf.front ? `Camera ${sel}` : ""}
              aria-hidden={i !== buf.front}
              onLoad={() => onLoad(i)}
              onError={() => i !== buf.front && onError()}
              style={{ visibility: showFrame && i === buf.front ? "visible" : "hidden" }}
            />
          ) : null,
        )}
        {!showFrame && <div className="no-signal">{link !== "open" ? "NO VIDEO" : status === "acquiring" ? "ACQUIRING…" : "NO VIDEO"}</div>}
        <svg className="reticle" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <g stroke="rgba(51,255,102,0.6)" strokeWidth="1" fill="none" vectorEffect="non-scaling-stroke">
            <path d="M50 40 V46 M50 54 V60 M40 50 H46 M54 50 H60" vectorEffect="non-scaling-stroke" />
            <path d="M6 14 V6 H14 M86 6 H94 V14 M94 86 V94 H86 M14 94 H6 V86" vectorEffect="non-scaling-stroke" />
          </g>
        </svg>
        {remote && <div className="cam-remote">CAMERAS SHOW KSP'S ACTIVE CRAFT</div>}
        <div className="cam-osd" aria-live="polite">
          {idx >= 0 ? `CAM ${idx + 1}/${names.length} · ` : ""}
          {sel.toUpperCase()} · {showFrame ? `LIVE ${fps} FPS` : status === "acquiring" ? "ACQ" : "LOS"}
        </div>
      </div>

      <div className="cam-switcher" role="group" aria-label="Camera source">
        <button className="cam-btn" onClick={() => select(cycleCamera(names, sel, -1))} aria-label="Previous camera" title="Previous (←)">
          ◀
        </button>
        {names.length <= 6 ? (
          <div className="cam-sources">
            {cameras.map((c, i) => (
              <button
                key={c.name}
                className={`cam-btn src ${c.name === sel ? "on" : ""}`}
                aria-pressed={c.name === sel}
                onClick={() => select(c.name)}
                title={`${c.name}${c.type ? ` (${c.type})` : ""} — key ${i + 1}`}
              >
                <b>{i + 1}</b>
                <span>{shortName(c.name)}</span>
              </button>
            ))}
          </div>
        ) : (
          <select className="cam-select" value={idx >= 0 ? sel : ""} onChange={(e) => select(e.target.value)} aria-label="Camera">
            {idx < 0 && <option value="">{sel}</option>}
            {cameras.map((c, i) => (
              <option key={c.name} value={c.name}>
                {i + 1}. {c.name} {c.type ? `(${c.type})` : ""}
              </option>
            ))}
          </select>
        )}
        <button className="cam-btn" onClick={() => select(cycleCamera(names, sel, 1))} aria-label="Next camera" title="Next (→)">
          ▶
        </button>
      </div>

      <div className="cam-tools">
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
        <button className="cam-btn" onClick={() => void refreshCameras()} disabled={link !== "open"} title="Re-read the camera list from Telemachus">
          ⟳ LIST
        </button>
        <button className="cam-btn" onClick={() => setAdding((a) => !a)} aria-expanded={adding} title="Add a camera by name">
          + CAM
        </button>
        {isManual && (
          <button className="cam-btn warn" onClick={() => removeCustomCamera(sel)} title="Remove this manually added camera">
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
            select(n);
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
      {link === "open" && !fromServer && (
        <p className="dim cam-hint">
          CAMERA LIST NOT READABLE FROM THIS ORIGIN. ADD HULL CAM NAMES WITH + CAM, OR ADD THIS PAGE TO ALLOWED_ORIGINS IN TELEMACHUS config.xml.
        </p>
      )}
    </div>
  );
}

/** Button label: drop the prefixes Telemachus adds ("RPMCamera-ExtCam1" → "ExtCam1", "TelemachusFlightCamera" → "Flight"). */
export function shortName(n: string): string {
  const s = n.replace(/^RPMCamera-/i, "").replace(/^Telemachus/, "").replace(/Camera$/, "") || n;
  return s.length > 12 ? s.slice(0, 11) + "…" : s;
}
