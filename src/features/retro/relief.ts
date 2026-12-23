/**
 * Turns terrain heights into a picture: colours by height (green lowlands to white peaks, or greys on a body without
 * a sea) lit from the north-west, so hills and valleys stand out. Pure: it fills pixel arrays, the canvas code puts
 * them on screen.
 */
export type Rgb = [number, number, number];

/** A rectangle of the surface, degrees. West may be below -180 or east above 180 (an area across the seam). */
export interface Area {
  north: number;
  south: number;
  west: number;
  east: number;
}
export const WHOLE_BODY: Area = { north: 90, south: -90, west: -180, east: 180 };

/** Heights over an area, `w` × `h` pixel centres, row 0 at the north. */
export function heightField(sample: (lat: number, lon: number) => number, area: Area, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const lat = area.north - ((y + 0.5) / h) * (area.north - area.south);
    for (let x = 0; x < w; x++) out[y * w + x] = sample(lat, area.west + ((x + 0.5) / w) * (area.east - area.west));
  }
  return out;
}

const SUN = (() => {
  // from the north-west (azimuth 315°), 45° up: the cartographers' convention, so hills don't look like valleys
  const az = (315 * Math.PI) / 180, alt = Math.PI / 4;
  return [Math.cos(alt) * Math.sin(az), Math.cos(alt) * Math.cos(az), Math.sin(alt)];
})();

/**
 * Light on each pixel, 0..1 (flat ground is about 0.7). Slopes are exaggerated so that the relief shows at any
 * scale: a rise of `relief` metres across `reach` pixels reads as a 45° slope. Along a row the ground is narrower
 * nearer the poles, which the shading allows for.
 */
export function hillShade(field: Float32Array, w: number, h: number, area: Area, relief: number, reach = 24, wrap = false): Float32Array {
  const out = new Float32Array(w * h);
  const scale = reach / Math.max(1, relief);
  const at = (x: number, y: number) => field[Math.max(0, Math.min(h - 1, y)) * w + (wrap ? (x + w) % w : Math.max(0, Math.min(w - 1, x)))];
  for (let y = 0; y < h; y++) {
    const lat = area.north - ((y + 0.5) / h) * (area.north - area.south);
    const squeeze = Math.max(0.15, Math.cos((lat * Math.PI) / 180));
    for (let x = 0; x < w; x++) {
      const gx = ((at(x + 1, y) - at(x - 1, y)) / 2) * scale / squeeze;
      const gy = ((at(x, y - 1) - at(x, y + 1)) / 2) * scale; // northward
      const n = Math.hypot(gx, gy, 1);
      out[y * w + x] = Math.max(0, (-gx * SUN[0] - gy * SUN[1] + SUN[2]) / n);
    }
  }
  return out;
}

type Stops = readonly (readonly [number, Rgb])[];
/** A body with a sea: lowland greens, dry uplands, rock, then snow. */
const EARTHLIKE: Stops = [[0, [74, 118, 66]], [0.18, [112, 142, 78]], [0.42, [168, 158, 108]], [0.66, [146, 114, 84]], [0.86, [168, 162, 156]], [1, [236, 236, 232]]];
/** A body without one: rock greys. */
const BARREN: Stops = [[0, [74, 70, 66]], [0.5, [126, 119, 110]], [1, [206, 201, 192]]];
const SHALLOW: Rgb = [58, 104, 140];
const DEEP: Rgb = [14, 36, 66];

const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** The colour of ground at height `h` (m), in a body whose land spans `range`. */
export function groundColor(h: number, ocean: boolean, range: { min: number; max: number }): Rgb {
  if (ocean && h < 0) return mix(SHALLOW, DEEP, Math.min(1, -h / 3000));
  const k = Math.max(0, Math.min(1, (h - range.min) / Math.max(1, range.max - range.min)));
  const stops = ocean ? EARTHLIKE : BARREN;
  const i = Math.max(1, stops.findIndex(([at]) => at >= k));
  const [a, ca] = stops[i - 1], [b, cb] = stops[i];
  return mix(ca, cb, b > a ? (k - a) / (b - a) : 0);
}

/** RGBA pixels: each height's colour, lit by its shade. The sea is flat and unlit. */
export function reliefPixels(field: Float32Array, shade: Float32Array, ocean: boolean, range: { min: number; max: number }): Uint8ClampedArray {
  const px = new Uint8ClampedArray(field.length * 4);
  for (let i = 0; i < field.length; i++) {
    const h = field[i];
    const c = groundColor(h, ocean, range);
    const light = ocean && h < 0 ? 1 : 0.35 + 0.95 * shade[i];
    px.set([c[0] * light, c[1] * light, c[2] * light, 255], i * 4);
  }
  return px;
}
