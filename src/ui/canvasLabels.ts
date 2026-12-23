/** Labels for marks on a canvas map, written last so that none covers another. */
export interface CanvasLabel {
  text: string;
  color: string;
  /** The mark it names, in canvas pixels. */
  x: number;
  y: number;
  /** How far from the mark to write (its radius). */
  gap: number;
  alpha: number;
  /** Higher is written first, so it's the one that gets a place. */
  priority: number;
}

/** A box already written on: text's left edge, baseline and width. */
export interface TakenSpot {
  x: number;
  y: number;
  w: number;
}

/**
 * Write the labels, the important ones first, each beside its mark (right or left, above or below) where it lands on
 * no other, or left out. With `width`, a label that would run off either side is moved to the other side instead.
 * With `outline`, each is edged in that colour first, to read on a busy background.
 */
export function writeLabels(g: CanvasRenderingContext2D, labels: CanvasLabel[], taken: TakenSpot[], width = Infinity, outline?: string): void {
  const used = [...taken];
  for (const l of [...labels].sort((a, b) => b.priority - a.priority)) {
    const w = g.measureText(l.text).width;
    const right = l.x + l.gap + 3, left = l.x - l.gap - 3 - w, above = l.y - l.gap - 1, below = l.y + l.gap + 11;
    const inside = (x: number) => width === Infinity || (x >= 0 && x + w <= width);
    const spot = [[right, above], [right, below], [left, above], [left, below]].find(
      ([x, y]) => inside(x) && !used.some((u) => x < u.x + u.w + 2 && u.x < x + w + 2 && Math.abs(y - u.y) < 12),
    );
    if (!spot) continue;
    used.push({ x: spot[0], y: spot[1], w });
    g.globalAlpha = l.alpha;
    if (outline) {
      g.lineWidth = 3;
      g.strokeStyle = outline;
      g.strokeText(l.text, spot[0], spot[1]);
    }
    g.fillStyle = l.color;
    g.fillText(l.text, spot[0], spot[1]);
  }
  g.globalAlpha = 1;
}
