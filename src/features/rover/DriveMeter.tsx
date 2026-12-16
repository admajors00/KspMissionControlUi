/** A bar for one wheel input: what we send, with a tick where KSP applies it. */
export function DriveMeter(props: { label: string; value: number; actual?: number; left: string; right: string; centre?: boolean }) {
  // centre: -1..1 from the middle; otherwise 0..1 from the left
  const pct = (v: number) => (props.centre ? 50 + v * 50 : Math.max(0, v) * 100);
  const bar = props.centre
    ? { left: `${Math.min(50, pct(props.value))}%`, width: `${Math.abs(props.value) * 50}%` }
    : { left: "0%", width: `${pct(props.value)}%` };
  return (
    <div className="drive-meter" aria-label={`${props.label} ${props.value.toFixed(2)}`}>
      <div className="drive-meter-head">
        <span>{props.label}</span>
        <b>{props.value >= 0 ? "+" : ""}{props.value.toFixed(2)}</b>
      </div>
      <div className="drive-meter-track">
        {props.centre && <div className="drive-meter-zero" />}
        <div className="drive-meter-bar" style={bar} />
        {props.actual !== undefined && <div className="drive-meter-actual" style={{ left: `${pct(props.actual)}%` }} title="Applied in KSP" />}
      </div>
      <div className="drive-meter-ends">
        <span>{props.left}</span>
        <span>{props.right}</span>
      </div>
    </div>
  );
}
