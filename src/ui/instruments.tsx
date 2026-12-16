// ---------- Attitude indicator: see ./navball.tsx ----------

export { Navball } from "./navball";

// ---------- Orbit plot ----------

export function OrbitPlot(props: {
  sma?: number;
  ecc?: number;
  argPe?: number;
  trueAnomaly?: number;
  bodyRadius?: number;
  bodyName?: string;
  atmosphere?: number;
}) {
  const { sma, ecc = 0, argPe = 0, trueAnomaly = 0, bodyRadius = 600000 } = props;
  const valid = sma !== undefined && Number.isFinite(sma) && sma > 0 && ecc < 1;
  const a = valid ? sma! : bodyRadius * 1.5;
  const e = valid ? ecc : 0;
  const b = a * Math.sqrt(1 - e * e);
  const c = a * e;
  const apR = a * (1 + e);
  const scale = 120 / Math.max(apR, bodyRadius * 1.4);
  const w = (argPe * Math.PI) / 180;
  const nu = (trueAnomaly * Math.PI) / 180;
  const r = (a * (1 - e * e)) / (1 + e * Math.cos(nu));
  const vx = r * Math.cos(nu + w) * scale;
  const vy = -r * Math.sin(nu + w) * scale;
  const pex = a * (1 - e) * Math.cos(w) * scale;
  const pey = -a * (1 - e) * Math.sin(w) * scale;
  const apx = -apR * Math.cos(w) * scale;
  const apy = apR * Math.sin(w) * scale;
  return (
    <svg viewBox="-140 -140 280 280" style={{ width: "100%", maxHeight: 340 }} role="img" aria-label="Orbit plot">
      <g stroke="rgba(51,255,102,0.12)">
        {[-120, -80, -40, 0, 40, 80, 120].map((g) => (
          <g key={g}>
            <line x1={g} x2={g} y1={-140} y2={140} />
            <line y1={g} y2={g} x1={-140} x2={140} />
          </g>
        ))}
      </g>
      {props.atmosphere ? (
        <circle r={(bodyRadius + props.atmosphere) * scale} fill="rgba(80,160,255,0.08)" stroke="rgba(80,160,255,0.3)" strokeDasharray="2 3" />
      ) : null}
      <circle r={bodyRadius * scale} fill="#0f3a1c" stroke="#33ff66" strokeWidth="1.5" />
      <text y="4" textAnchor="middle" fill="#33ff66" fontSize="10" fontFamily="Share Tech Mono">
        {props.bodyName?.toUpperCase() ?? ""}
      </text>
      {valid && (
        <g style={{ filter: "drop-shadow(0 0 3px #33ff66)" }}>
          <ellipse
            cx={-c * scale}
            cy={0}
            rx={a * scale}
            ry={b * scale}
            fill="none"
            stroke="#33ff66"
            strokeWidth="1.5"
            transform={`rotate(${-argPe})`}
          />
          <g fill="#ffb000" fontSize="10" fontFamily="Share Tech Mono">
            <circle cx={pex} cy={pey} r="3" />
            <text x={pex + 5} y={pey - 4}>Pe</text>
            <circle cx={apx} cy={apy} r="3" />
            <text x={apx + 5} y={apy - 4}>Ap</text>
          </g>
          <circle cx={vx} cy={vy} r="4.5" fill="#fff" stroke="#33ff66" strokeWidth="2" />
        </g>
      )}
      {!valid && (
        <text y="118" textAnchor="middle" fill="#ffb000" fontSize="12" fontFamily="Share Tech Mono">
          {ecc >= 1 ? "ESCAPE TRAJECTORY" : "NO ORBIT SOLUTION"}
        </text>
      )}
    </svg>
  );
}

// ---------- CRT overlay ----------

export function CRTOverlay(props: { enabled: boolean }) {
  return <div className={`crt-overlay ${props.enabled ? "" : "off"}`} aria-hidden />;
}
