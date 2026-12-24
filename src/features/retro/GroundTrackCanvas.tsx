import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { fmtLatLon } from "../../ui/format";
import { biomeAt } from "./biomes";
import { closeUpHeight } from "./closeUp";
import { insetBox } from "./drawCloseUp";
import { drawGroundMap } from "./drawGroundMap";
import type { LatLon } from "../../core/links/types";
import type { GroundScene } from "./mapDrawing";
import { biomeImage, closeUpImage, reliefImage } from "./mapImages";
import { heightRange, isComplete, surfaceHeight } from "./terrain";

/** Widest the map is drawn (px), centred in a wider panel. It is always twice as wide as tall. */
const MAX_WIDTH = 960;

/** The flat map of a body, sized to its panel, with what is under the pointer. */
export function GroundTrackCanvas({ scene, label, closeUpOpen, onCloseUpOpen }: {
  scene: GroundScene;
  label: string;
  /** The close-up inset is shown (otherwise only a tab to bring it back). */
  closeUpOpen: boolean;
  onCloseUpOpen: (open: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, dpr: 1 });
  // the readout under the map keeps the pointer itself, so moving the mouse doesn't redraw the map
  const point = useRef<(p: LatLon | null) => void>(null);
  // remade as each row of terrain arrives (a new grid object), not on every telemetry update
  const { terrain, biomes, closeUp } = scene;
  const relief = useMemo(() => (terrain?.loaded ? reliefImage(terrain) : null), [terrain]);
  const biomeLayer = useMemo(() => (biomes?.loaded ? biomeImage(biomes) : null), [biomes]);
  const closeLayer = useMemo(
    () => (closeUp?.loaded && terrain ? closeUpImage(closeUp, terrain.ocean, heightRange(terrain)) : null),
    [closeUp, terrain],
  );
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
    drawGroundMap(g, w, h, scene, { relief, biomes: biomeLayer, closeUp: closeUpOpen ? closeLayer : null });
  }, [w, h, size.dpr, scene, relief, biomeLayer, closeLayer, closeUpOpen]);

  return (
    <div className="ground-map" ref={box}>
      <div className="ground-map-frame" style={w ? { width: w, height: h } : undefined}>
        <canvas
          ref={canvas}
          role="img"
          aria-label={label}
          className="ground-map-canvas"
          style={w ? { width: w, height: h } : undefined}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            point.current?.({ lat: 90 - ((e.clientY - r.top) / r.height) * 180, lon: ((e.clientX - r.left) / r.width) * 360 - 180 });
          }}
          onPointerLeave={() => point.current?.(null)}
        />
        {closeLayer && w > 0 && <InsetToggle open={closeUpOpen} title={scene.closeUpTitle ?? "CLOSE-UP"} w={w} h={h} onOpen={onCloseUpOpen} />}
      </div>
      <PointerReadout scene={scene} point={point} />
    </div>
  );
}

/** What is under the pointer. Its own component, so only this redraws as the pointer moves. */
function PointerReadout({ scene, point }: { scene: GroundScene; point: RefObject<((p: LatLon | null) => void) | null> }) {
  const [at, setAt] = useState<LatLon | null>(null);
  useEffect(() => {
    point.current = setAt;
    return () => void (point.current = null);
  }, [point]);
  return at && <div className="ground-map-pointer">{underPointer(scene, at.lat, at.lon)}</div>;
}

/** The close-up's minimise button on its title bar, or, minimised, a tab in the map's corner that brings it back. */
function InsetToggle({ open, title, w, h, onOpen }: { open: boolean; title: string; w: number; h: number; onOpen: (open: boolean) => void }) {
  if (!open) {
    return (
      <button type="button" className="ground-map-inset-toggle" style={{ right: 6, bottom: 8 }} title="Show the close-up" onClick={() => onOpen(true)}>
        {`▸ ${title.toUpperCase()}`}
      </button>
    );
  }
  const { left, top, size } = insetBox(w, h);
  return (
    <button type="button" className="ground-map-inset-toggle" style={{ right: w - (left + size + 2), top: top - 18 }} title="Minimise the close-up" aria-label="Minimise the close-up" onClick={() => onOpen(false)}>
      –
    </button>
  );
}

/** Latitude and longitude, biome and height of the ground at a point, as far as they are known. */
function underPointer(s: GroundScene, lat: number, lon: number): string {
  const biome = s.biomes && biomeAt(s.biomes, lat, lon);
  const fine = s.closeUp && closeUpHeight(s.closeUp, lat, lon);
  const height = fine ?? (s.terrain && isComplete(s.terrain) ? surfaceHeight(s.terrain, lat, lon) : undefined);
  const metres = height === undefined ? "" : `${Math.round(s.terrain?.ocean ? Math.max(0, height) : height).toLocaleString("en-US")} M`;
  return [fmtLatLon(lat, lon), biome?.toUpperCase(), metres].filter(Boolean).join(" · ");
}
