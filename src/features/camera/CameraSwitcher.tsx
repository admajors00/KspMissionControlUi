import { cycleCamera } from "../../core/api/cameras";
import type { FeedCamera } from "../../core/cameras/types";

/** Previous / next and a drop-down of every camera. */
export function CameraSwitcher({ cameras, selected, onSelect }: { cameras: FeedCamera[]; selected: string; onSelect: (key: string) => void }) {
  const keys = cameras.map((c) => c.key);
  const idx = keys.indexOf(selected);
  return (
    <div className="cam-switcher" role="group" aria-label="Camera source">
      <button className="cam-btn" onClick={() => onSelect(cycleCamera(keys, selected, -1))} aria-label="Previous camera" title="Previous (←)">
        ◀
      </button>
      <select className="cam-select" value={idx >= 0 ? selected : ""} onChange={(e) => onSelect(e.target.value)} aria-label="Camera" title="Camera (← → or 1–9)">
        {idx < 0 && <option value="">{selected.replace(/^\w+:/, "")}</option>}
        {cameras.map((c, i) => (
          <option key={c.key} value={c.key}>
            {i + 1}. {c.name} ({c.source === "jrti" ? "JRTI" : c.type || "TELEMACHUS"})
          </option>
        ))}
      </select>
      <button className="cam-btn" onClick={() => onSelect(cycleCamera(keys, selected, 1))} aria-label="Next camera" title="Next (→)">
        ▶
      </button>
    </div>
  );
}
