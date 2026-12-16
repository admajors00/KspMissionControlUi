import { useStore } from "zustand";
import { useNumbers, useService } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { SevenSeg } from "../../ui/components";
import { fmtNum } from "../../ui/format";
import { Navball } from "../../ui/navball";
import { flightControl } from "./FlightControl";
import { useNavMarkers } from "./useNavMarkers";

export function NavballPanel() {
  const { hdg, pitch, roll } = useNumbers({ hdg: K.heading, pitch: K.pitch, roll: K.roll });
  const manualOut = useStore(useService(flightControl).store, (s) => s.output);
  const nav = useNavMarkers();
  return (
    <>
      <div style={{ display: "grid", placeItems: "center" }}>
        <Navball heading={hdg} pitch={pitch} roll={roll} size={300} input={manualOut} markers={nav.markers} speed={nav.speed} />
        <div className="nav-mode" role="group" aria-label="Navball speed mode">
          {(["AUTO", "SRF", "ORB"] as const).map((m) => (
            <button key={m} className={`cam-btn ${nav.mode === m ? "on" : ""}`} aria-pressed={nav.mode === m} onClick={() => nav.setMode(m)}>
              {m === "AUTO" ? "AUTO" : m === "SRF" ? "SURFACE" : "ORBIT"}
            </button>
          ))}
        </div>
      </div>
      <div className="row">
        <SevenSeg label="HDG" value={fmtNum(hdg, 1)} unit="°" tone="green" />
        <SevenSeg label="PITCH" value={fmtNum(pitch, 1)} unit="°" tone="green" />
        <SevenSeg label="ROLL" value={fmtNum(roll, 1)} unit="°" tone="green" />
      </div>
    </>
  );
}
