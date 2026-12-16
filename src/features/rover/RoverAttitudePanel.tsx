import { useNumbers } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { AttitudeIndicator } from "../../ui/attitude";
import { bankFromTelemachus, tiltLevel } from "../../ui/attitudeMath";
import { SevenSeg } from "../../ui/components";
import { fmtNum } from "../../ui/format";

/** Car-style attitude indicator with slope, tilt and heading readouts. */
export function RoverAttitudePanel() {
  const { p, r, hdg } = useNumbers({ p: K.pitch, r: K.roll, hdg: K.heading });
  const bank = r !== undefined ? bankFromTelemachus(r) : undefined;
  const level = p !== undefined && bank !== undefined ? tiltLevel(p, bank) : "ok";
  const tone = level === "warning" ? "red" : level === "caution" ? "amber" : "green";
  return (
    <>
      <div style={{ display: "grid", placeItems: "center" }}>
        <AttitudeIndicator pitch={p} roll={r} heading={hdg} size={270} />
      </div>
      <div className="row">
        <SevenSeg label="SLOPE" value={fmtNum(p, 0)} unit="°" tone={tone} />
        <SevenSeg label="TILT" value={bank === undefined ? "---" : Math.abs(bank).toFixed(0)} unit={bank === undefined || Math.abs(bank) < 0.5 ? "°" : bank > 0 ? "° R" : "° L"} tone={tone} />
        <SevenSeg label="HDG" value={fmtNum(hdg, 0)} unit="°" tone="green" />
      </div>
    </>
  );
}
