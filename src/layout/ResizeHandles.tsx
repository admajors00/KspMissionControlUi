import { clampHeight, clampSpan, type Item, MAX_SPAN, updateItem } from "../../shared/config/model";
import { useServices } from "../app/hooks";

/**
 * Drag the right edge to change the width (snaps to columns), the bottom edge to set a height (snaps to 10 px),
 * or the corner for both. Double-click the bottom edge to go back to "as tall as the content".
 */
export function ResizeHandles({ target, item, onLive, widthless }: { target: React.RefObject<HTMLElement | null>; item: Item; onLive: (v: { span: number; height?: number } | null) => void; widthless?: boolean }) {
  const { layout } = useServices();
  const start = (e: React.PointerEvent, w: boolean, h: boolean) => {
    const el = target.current;
    const grid = el?.parentElement;
    if (!el || !grid) return;
    e.preventDefault();
    e.stopPropagation();
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(grid);
    const gap = parseFloat(cs.columnGap) || 12;
    const col = (grid.clientWidth - parseFloat(cs.paddingLeft || "0") - parseFloat(cs.paddingRight || "0") - gap * (MAX_SPAN - 1)) / MAX_SPAN;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let cur = { span: item.span, height: item.height };
    const move = (ev: PointerEvent) => {
      const span = w ? clampSpan((r.width + ev.clientX - x0 + gap) / (col + gap)) : item.span;
      const height = h ? clampHeight(Math.round((r.height + ev.clientY - y0) / 10) * 10) : item.height;
      cur = { span, height };
      onLive(cur);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      onLive(null);
      if (cur.span !== item.span || cur.height !== item.height) layout.edit((t) => updateItem(t, item.id, { span: cur.span, height: cur.height }));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const auto = () => item.height !== undefined && layout.edit((t) => updateItem(t, item.id, { height: undefined }));
  return (
    <>
      {!widthless && <span className="rz rz-e" onPointerDown={(e) => start(e, true, false)} title="Drag to change the width" aria-hidden />}
      <span className="rz rz-s" onPointerDown={(e) => start(e, false, true)} onDoubleClick={auto} title="Drag to set a height; double-click for automatic" aria-hidden />
      {!widthless && <span className="rz rz-se" onPointerDown={(e) => start(e, true, true)} onDoubleClick={auto} title="Drag to resize" aria-hidden />}
    </>
  );
}
