import { type ReactNode, useEffect, useRef, useState } from "react";

/** Colours for other craft and places on the maps: none is the followed craft's green or its ground track's amber. */
const MARKER_COLORS = ["#ff7ad9", "#5cc8ff", "#ffe066", "#b48cff", "#ff8f6b", "#5ff0d8", "#d7ff8a", "#ffb3c7"];
export const markerColor = (index: number) => MARKER_COLORS[((index % MARKER_COLORS.length) + MARKER_COLORS.length) % MARKER_COLORS.length];

/** A row of chips under a map (menus and toggles). A `DropList` in it opens over the map, across the row's width. */
export function ChipRow({ children }: { children: ReactNode }) {
  return <div className="chip-row map-chips">{children}</div>;
}

/**
 * A chip that opens a list of checkboxes floating over the map, so the panel keeps its size. The list scrolls when it is
 * long; a click outside it, the chip again or Escape closes it. Goes inside a `ChipRow`.
 */
export function DropList({ chip, label, children }: { chip: string; label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const here = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!here.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <span ref={here} style={{ display: "contents" }}>
      <button type="button" className={`chip ${open ? "on" : ""}`} aria-expanded={open} onClick={() => setOpen(!open)}>
        {`${chip} ${open ? "▴" : "▾"}`}
      </button>
      {open && (
        <div role="group" aria-label={label} className="check-list drop">
          {children}
        </div>
      )}
    </span>
  );
}

/** One choice: a checkbox, a name in its marker's colour, and a dim detail. */
export function CheckRow(p: { color: string; checked: boolean; onToggle: () => void; name: string; detail: string }) {
  return (
    <label className="check-row">
      <input type="checkbox" checked={p.checked} onChange={p.onToggle} />
      <span style={{ color: p.color }}>{p.name.toUpperCase()}</span>
      <span className="dim">{p.detail.toUpperCase()}</span>
    </label>
  );
}
