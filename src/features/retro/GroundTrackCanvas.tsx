import { useEffect, useMemo, useRef, useState } from "react";
import { fmtLatLon } from "../../ui/format";
import { type GroundScene, drawGroundMap, reliefImage } from "./drawGroundMap";

/** Widest the map is drawn (px), centred in a wider panel. It is always twice as wide as tall. */
const MAX_WIDTH = 960;

/** The flat map of a body, sized to its panel, with the latitude and longitude under the pointer. */
export function GroundTrackCanvas({ scene, label }: { scene: GroundScene; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, dpr: 1 });
  const [pointer, setPointer] = useState<{ lat: number; lon: number } | null>(null);
  // rebuilt as each row of terrain arrives (a new grid object), not on every telemetry update
  const relief = useMemo(() => (scene.terrain?.loaded ? reliefImage(scene.terrain) : null), [scene.terrain]);
  const w = Math.min(MAX_WIDTH, size.w);
  const h = Math.round(w / 2);

  useEffect(() => {
    const b = box.current!;
    const measure = () => setSize({ w: b.clientWidth, dpr: window.devicePixelRatio || 1 });
    const seen = new ResizeObserver(measure);
    seen.observe(b);
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current!;
    if (!w || !h) return;
    const pw = Math.round(w * size.dpr), ph = Math.round(h * size.dpr);
    if (c.width !== pw || c.height !== ph) {
      c.width = pw;
      c.height = ph;
    }
    const g = c.getContext("2d");
    if (!g) return;
    g.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
    drawGroundMap(g, w, h, scene, relief);
  });

  return (
    <div className="ground-map" ref={box}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={label}
        className="ground-map-canvas"
        style={w ? { width: w, height: h } : undefined}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setPointer({ lat: 90 - ((e.clientY - r.top) / r.height) * 180, lon: ((e.clientX - r.left) / r.width) * 360 - 180 });
        }}
        onPointerLeave={() => setPointer(null)}
      />
      {pointer && <div className="ground-map-pointer">{fmtLatLon(pointer.lat, pointer.lon)}</div>}
    </div>
  );
}
