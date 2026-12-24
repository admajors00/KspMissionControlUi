import { useEffect, useState } from "react";
import type { CameraZoom, FeedCamera } from "../../core/cameras/types";

/** Zoom for sources with camera controls (JRTI field of view). Narrower FoV = more zoom. */
export function ZoomControl({ cam }: { cam: FeedCamera }) {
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
    // a new camera object arrives with every list read; only another camera means asking again
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
