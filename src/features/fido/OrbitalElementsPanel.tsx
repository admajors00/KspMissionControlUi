import { KV, SevenSeg } from "../../ui/components";
import { fmtDeg, fmtDist, fmtDuration, fmtNum } from "../../ui/format";
import { useOrbit } from "./useOrbit";

export function OrbitalElementsPanel() {
  const { ap, pe, tAp, tPe, inc, ecc, sma, period, argPe, lan, ta, body, b } = useOrbit();
  const [apV, apU] = fmtDist(ap);
  const [peV, peU] = fmtDist(pe);
  return (
    <>
      <div className="row">
        <SevenSeg label="APOAPSIS" value={apV} unit={apU} tone="green" />
        <SevenSeg label="PERIAPSIS" value={peV} unit={peU} tone={pe !== undefined && pe < (b?.atmo ?? 0) ? "red" : "green"} />
      </div>
      <div className="screen">
        <KV
          rows={[
            ["REF BODY", body?.toUpperCase() ?? "----"],
            ["T-AP", fmtDuration(tAp)],
            ["T-PE", fmtDuration(tPe)],
            ["INCLINATION", fmtDeg(inc, 3)],
            ["ECCENTRICITY", fmtNum(ecc, 5)],
            ["SEMI-MAJOR AX", fmtDist(sma).join(" ")],
            ["PERIOD", fmtDuration(period)],
            ["ARG PE", fmtDeg(argPe, 2)],
            ["LAN", fmtDeg(lan, 2)],
            ["TRUE ANOM", fmtDeg(ta, 2)],
          ]}
        />
      </div>
      {pe !== undefined && b?.atmo !== undefined && pe < b.atmo && <div className="screen amber">⚠ PERIAPSIS BELOW ATMOSPHERE ({fmtDist(b.atmo).join(" ")})</div>}
    </>
  );
}
