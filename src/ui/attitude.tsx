import { useEffect, useRef, useState } from "react";
import { angleDiff, bankFromTelemachus, headingTicks, horizonTransform, tiltLevel } from "./attitudeMath";

/**
 * Eases telemetry (a few updates a second) to 60 fps. Angles ease the short way round. The loop runs only while the
 * picture is moving towards a new value, and sleeps once it gets there.
 */
function useEased(target: { pitch: number; bank: number; heading: number }) {
  const [cur, setCur] = useState(target);
  const shown = useRef(target);
  const { pitch, bank, heading } = target;
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const k = 1 - Math.exp(-Math.max(0, now - last) / 90);
      last = now;
      const c = shown.current;
      const n = {
        pitch: c.pitch + (pitch - c.pitch) * k,
        bank: c.bank + angleDiff(c.bank, bank) * k,
        heading: (c.heading + angleDiff(c.heading, heading) * k + 360) % 360,
      };
      const there = Math.abs(pitch - n.pitch) < 1e-3 && Math.abs(angleDiff(n.bank, bank)) < 1e-3 && Math.abs(angleDiff(n.heading, heading)) < 1e-3;
      shown.current = there ? { pitch, bank, heading } : n;
      setCur(shown.current);
      if (!there) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [pitch, bank, heading]);
  return cur;
}

const BANK_MARKS = [-45, -30, -20, -10, 0, 10, 20, 30, 45];

/**
 * Attitude indicator for a ground vehicle: an artificial horizon (sky above, ground below) that tilts and slides
 * with roll and pitch, a bank scale with rollover caution/warning arcs, a pitch ladder in 5° steps, a heading
 * tape and a fixed rear-view vehicle symbol. Takes Telemachus-convention roll (positive = left side down).
 */
export function AttitudeIndicator(props: { pitch?: number; roll?: number; heading?: number; size?: number }) {
  const size = props.size ?? 280;
  const valid = props.pitch !== undefined && props.roll !== undefined;
  const target = {
    pitch: props.pitch ?? 0,
    bank: props.roll !== undefined ? bankFromTelemachus(props.roll) : 0,
    heading: props.heading ?? 0,
  };
  const cur = useEased(target);
  const level = valid ? tiltLevel(target.pitch, target.bank) : "ok";

  // Drawn in a 200×236 box: 200×200 horizon, heading tape below.
  const R = 92;
  const ppd = 3; // pixels per degree of pitch
  const h = horizonTransform(cur.pitch, cur.bank, ppd);
  const ladder = [];
  for (let p = -45; p <= 45; p += 5) {
    if (p === 0) continue;
    const w = p % 10 === 0 ? 26 : 14;
    ladder.push(
      <g key={p} transform={`translate(0 ${-p * ppd})`}>
        <line x1={-w} x2={w} y1={0} y2={0} className="ai-ladder" />
        {p % 10 === 0 && (
          <>
            <text x={-w - 4} y={3.5} textAnchor="end" className="ai-ladder-text">{Math.abs(p)}</text>
            <text x={w + 4} y={3.5} className="ai-ladder-text">{Math.abs(p)}</text>
          </>
        )}
      </g>,
    );
  }
  const rad = (d: number) => (d * Math.PI) / 180;
  const arc = (from: number, to: number, r: number) => {
    // angles measured from straight up, clockwise
    const p = (a: number) => [Math.sin(rad(a)) * r, -Math.cos(rad(a)) * r];
    const [x1, y1] = p(from);
    const [x2, y2] = p(to);
    return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
  };

  return (
    <svg
      className={`ai ai-${level} ${valid ? "" : "ai-nodata"}`}
      viewBox="-100 -100 200 236"
      width={size}
      height={(size * 236) / 200}
      role="img"
      aria-label={valid ? `Attitude: pitch ${target.pitch.toFixed(0)} degrees, bank ${target.bank.toFixed(0)} degrees, heading ${target.heading.toFixed(0)}` : "Attitude: no data"}
    >
      <defs>
        <clipPath id="ai-clip">
          <circle r={R} />
        </clipPath>
      </defs>
      <circle r={R + 6} className="ai-bezel" />
      <g clipPath="url(#ai-clip)">
        <g transform={`rotate(${h.rotate}) translate(0 ${h.dy})`}>
          <rect x={-400} y={-800} width={800} height={800} className="ai-sky" />
          <rect x={-400} y={0} width={800} height={800} className="ai-ground" />
          <line x1={-400} x2={400} y1={0} y2={0} className="ai-horizon" />
          {ladder}
        </g>
      </g>
      {/* bank scale: caution 20–35°, warning beyond 35°, fixed to the case */}
      <path d={arc(20, 35, R + 1)} className="ai-arc caution" />
      <path d={arc(-35, -20, R + 1)} className="ai-arc caution" />
      <path d={arc(35, 60, R + 1)} className="ai-arc warning" />
      <path d={arc(-60, -35, R + 1)} className="ai-arc warning" />
      {BANK_MARKS.map((m) => (
        <line key={m} x1={0} x2={0} y1={-R} y2={-R + (m % 30 === 0 || Math.abs(m) === 45 ? 9 : 5)} transform={`rotate(${m})`} className="ai-bank-tick" />
      ))}
      {/* bank pointer turns with the ground */}
      <path d={`M 0 ${-R + 10} l -6 10 h 12 z`} transform={`rotate(${h.rotate})`} className="ai-bank-pointer" />
      {/* fixed vehicle symbol: rear view of a rover */}
      <g className="ai-vehicle">
        <path d="M -34 0 H -14 M 14 0 H 34" />
        <rect x={-14} y={-7} width={28} height={11} rx={2} />
        <rect x={-19} y={1} width={7} height={11} rx={2} />
        <rect x={12} y={1} width={7} height={11} rx={2} />
        <circle r={1.6} />
      </g>
      {/* heading tape */}
      <g transform="translate(0 116)">
        <rect x={-90} y={-12} width={180} height={24} className="ai-tape" />
        {headingTicks(cur.heading, 60).map((t) => (
          <g key={t.deg + ":" + t.offset.toFixed(1)} transform={`translate(${t.offset * 3} 0)`}>
            <line y1={-12} y2={t.major ? -5 : -8} className="ai-tape-tick" />
            {t.label && (
              <text y={7} textAnchor="middle" className={`ai-tape-text ${t.label.length === 1 ? "cardinal" : ""}`}>
                {t.label}
              </text>
            )}
          </g>
        ))}
        <path d="M 0 -12 l -5 -7 h 10 z" className="ai-tape-pointer" />
      </g>
      {!valid && (
        <text y={4} textAnchor="middle" className="ai-flag">
          NO ATT
        </text>
      )}
    </svg>
  );
}
