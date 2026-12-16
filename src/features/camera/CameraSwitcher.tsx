import { cycleCamera } from "../../core/api/cameras";
import type { FeedCamera } from "../../core/cameras/types";
import { shortName } from "./cameraPrefs";

/** Previous / next and a button per camera (a menu when there are many). */
export function CameraSwitcher({ cameras, selected, onSelect }: { cameras: FeedCamera[]; selected: string; onSelect: (key: string) => void }) {
  const keys = cameras.map((c) => c.key);
  const idx = keys.indexOf(selected);
  return (
    <div className="cam-switcher" role="group" aria-label="Camera source">
      <button className="cam-btn" onClick={() => onSelect(cycleCamera(keys, selected, -1))} aria-label="Previous camera" title="Previous (←)">
        ◀
      </button>
      {cameras.length <= 6 ? (
        <div className="cam-sources">
          {cameras.map((c, i) => (
            <button
              key={c.key}
              className={`cam-btn src ${c.key === selected ? "on" : ""} ${c.source === "jrti" ? "hq" : ""}`}
              aria-pressed={c.key === selected}
              onClick={() => onSelect(c.key)}
              title={`${c.name} (${c.type}) — key ${i + 1}`}
            >
              <b>{i + 1}</b>
              <span>{shortName(c.name)}</span>
            </button>
          ))}
        </div>
      ) : (
        <select className="cam-select" value={idx >= 0 ? selected : ""} onChange={(e) => onSelect(e.target.value)} aria-label="Camera">
          {idx < 0 && <option value="">{selected.replace(/^\w+:/, "")}</option>}
          {cameras.map((c, i) => (
            <option key={c.key} value={c.key}>
              {i + 1}. {c.name} ({c.source === "jrti" ? "JRTI" : c.type || "TELEMACHUS"})
            </option>
          ))}
        </select>
      )}
      <button className="cam-btn" onClick={() => onSelect(cycleCamera(keys, selected, 1))} aria-label="Next camera" title="Next (→)">
        ▶
      </button>
    </div>
  );
}
