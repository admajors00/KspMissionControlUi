import { useEffect, useRef, useState } from "react";
import type { FeedCamera } from "../../core/cameras/types";
import { Reticle } from "./Reticle";

/** Telemachus snapshots, polled and double-buffered. */
export function SnapshotView(props: { cam: FeedCamera; fps: number; index: number; count: number; remote: boolean }) {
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
