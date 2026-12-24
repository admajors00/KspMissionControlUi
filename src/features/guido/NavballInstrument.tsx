import { useStore } from "zustand";
import { useNumbers, useService } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { Navball } from "../../ui/navball";
import { flightControl } from "./FlightControl";
import { useAimMarkers } from "./useAimMarkers";
import { useNavMarkers } from "./useNavMarkers";

/** The navball with its speed-mode switch. */
export function NavballInstrument() {
  const { hdg, pitch, roll } = useNumbers({ hdg: K.heading, pitch: K.pitch, roll: K.roll });
  const manualOut = useStore(useService(flightControl).store, (s) => s.output);
  const nav = useNavMarkers();
  const aim = useAimMarkers();
  return (
    <div className="navball-wrap">
      <Navball heading={hdg} pitch={pitch} roll={roll} size={300} input={manualOut} markers={[...nav.markers, ...aim]} speed={nav.speed} />
      <div className="nav-mode" role="group" aria-label="Navball speed mode">
        {(["AUTO", "SRF", "ORB"] as const).map((m) => (
          <button key={m} className={`cam-btn ${nav.mode === m ? "on" : ""}`} aria-pressed={nav.mode === m} onClick={() => nav.setMode(m)}>
            {m === "AUTO" ? "AUTO" : m === "SRF" ? "SURFACE" : "ORBIT"}
          </button>
        ))}
      </div>
    </div>
  );
}
