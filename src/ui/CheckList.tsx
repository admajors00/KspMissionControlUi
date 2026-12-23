import type { ReactNode } from "react";

/** Colours for other craft and places on the maps: none is the followed craft's green or its ground track's amber. */
const MARKER_COLORS = ["#ff7ad9", "#5cc8ff", "#ffe066", "#b48cff", "#ff8f6b", "#5ff0d8", "#d7ff8a", "#ffb3c7"];
export const markerColor = (index: number) => MARKER_COLORS[((index % MARKER_COLORS.length) + MARKER_COLORS.length) % MARKER_COLORS.length];

/** A row of chips above a map (menus and toggles). */
export function ChipRow({ children }: { children: ReactNode }) {
  return <div className="chip-row">{children}</div>;
}

/** A dropdown list of checkboxes that scrolls when it is long, as the maps use to choose what they show. */
export function CheckList({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="check-list">
      {children}
    </div>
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
