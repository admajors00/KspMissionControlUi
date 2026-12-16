import type { FeatureModule } from "../../app/feature";
import { definePanel } from "../../app/panel";
import { flightControl } from "./FlightControl";
import { ManualControlPanel } from "./ManualControlPanel";
import { MechJebPanel } from "./MechJebPanel";
import { NavballPanel } from "./NavballPanel";
import { SasPanel } from "./SasPanel";

export const guido: FeatureModule = {
  id: "guido",
  panels: [
    definePanel({ type: "navball", title: "FLIGHT DIRECTOR / ATTITUDE INDICATOR", category: "GUIDANCE", description: "KSP-style navball (gimbal) with prograde, normal and radial markers.", span: 5, Panel: NavballPanel }),
    definePanel({ type: "sas", title: "STABILITY AUGMENTATION", category: "GUIDANCE", description: "SAS and RCS toggles with the SAS mode selector.", span: 4, Panel: SasPanel }),
    definePanel({ type: "mechjeb", title: "MECHJEB SMART A.S.S.", category: "GUIDANCE", description: "MechJeb attitude commands (needs MechJeb).", span: 3, Panel: MechJebPanel }),
    definePanel({ type: "manual-control", title: "MANUAL CONTROL — KEYBOARD / FLY-BY-WIRE", category: "GUIDANCE", description: "Keyboard flying (WASD QE, IJKL HN) and fly-by-wire sliders.", span: 12, hazard: true, Panel: ManualControlPanel }),
  ],
  controlSchemes: (s) => [flightControl(s)],
};
