import { TRACK_CHOICES } from "../core/layout/trackOrbits";

/** The "ground track ahead" setting of a map module. */
export function TrackOrbitsField({ value, onChange }: { value: number; onChange: (laps: number) => void }) {
  return (
    <label className="field">
      GROUND TRACK AHEAD
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {TRACK_CHOICES.map((n) => (
          <option key={n} value={n}>
            {n === 0 ? "OFF" : `${n} ORBIT${n > 1 ? "S" : ""}`}
          </option>
        ))}
      </select>
    </label>
  );
}
