/** Crosshair and corner marks over the picture. */
export function Reticle() {
  return (
    <svg className="reticle" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <g stroke="rgba(51,255,102,0.6)" strokeWidth="1" fill="none" vectorEffect="non-scaling-stroke">
        <path d="M50 40 V46 M50 54 V60 M40 50 H46 M54 50 H60" vectorEffect="non-scaling-stroke" />
        <path d="M6 14 V6 H14 M86 6 H94 V14 M94 86 V94 H86 M14 94 H6 V86" vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}
