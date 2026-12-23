/** The ground track map's pictures (relief, biomes, close-up) as small canvases, stretched over the map when drawn. */
import { type BiomeGrid, biomeColor } from "./biomes";
import { type CloseUp, closeUpArea, closeUpHeight } from "./closeUp";
import { WHOLE_BODY, heightField, hillShade, reliefPixels } from "./relief";
import { type HeightGrid, heightRange, smoothHeight } from "./terrain";

/** Pixels across the whole-body pictures (half as many down): four per 3° sample, smoothed between them. */
const RELIEF_WIDTH = 480;
const CLOSE_PIXELS = 160;

function canvasOf(w: number, h: number, pixels: Uint8ClampedArray): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) g.putImageData(new ImageData(new Uint8ClampedArray(pixels), w, h), 0, 0);
  return c;
}

/** The body's relief. Rows not read yet are left dark. */
export function reliefImage(grid: HeightGrid): HTMLCanvasElement {
  const w = RELIEF_WIDTH, h = RELIEF_WIDTH / 2;
  const range = heightRange(grid);
  const field = heightField((lat, lon) => smoothHeight(grid, lat, lon), WHOLE_BODY, w, h);
  const shade = hillShade(field, w, h, WHOLE_BODY, (range.max - range.min) / 2, 24, true);
  const px = reliefPixels(field, shade, grid.ocean, range);
  const filled = Math.ceil((grid.loaded / grid.rows) * h);
  px.fill(0, filled * w * 4); // transparent below the rows read so far
  return canvasOf(w, h, px);
}

/** Each biome in its own colour, see-through, with its borders drawn darker. */
export function biomeImage(b: BiomeGrid): HTMLCanvasElement {
  const w = b.cols * 4, h = b.rows * 4;
  const px = new Uint8ClampedArray(w * h * 4);
  const cell = (x: number, y: number) => {
    const r = Math.floor((y / h) * b.rows), c = Math.floor(((x + w) % w) / w * b.cols);
    return r < b.loaded ? b.cells[r * b.cols + c] : -1;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = cell(x, y);
      if (i < 0) continue;
      const edge = cell(x + 1, y) !== i || (y + 1 < h && cell(x, y + 1) !== i);
      const [r, g, bl] = biomeColor(b.names[i]);
      px.set(edge ? [r * 0.4, g * 0.4, bl * 0.4, 200] : [r, g, bl, 55], (y * w + x) * 4);
    }
  return canvasOf(w, h, px);
}

/** The close-up's relief, coloured on the body's own height range so the two match. */
export function closeUpImage(c: CloseUp, ocean: boolean, range: { min: number; max: number }): HTMLCanvasElement {
  const n = CLOSE_PIXELS;
  const area = closeUpArea(c);
  const field = heightField((lat, lon) => closeUpHeight(c, lat, lon) ?? 0, area, n, n);
  let lo = Infinity, hi = -Infinity;
  for (const v of field) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  // shade by the relief in the square itself, so a gentle plain still shows its rises
  const shade = hillShade(field, n, n, area, Math.max(150, (hi - lo) / 2), 30);
  return canvasOf(n, n, reliefPixels(field, shade, ocean, range));
}
