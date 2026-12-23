import type { FeatureModule } from "../app/feature";
import { booster } from "./booster";
import { camera } from "./camera";
import { capcom } from "./capcom";
import { eecom } from "./eecom";
import { fido } from "./fido";
import { flight } from "./flight";
import { guido } from "./guido";
import { inco } from "./inco";
import { instruments } from "./instruments";
import { krpc } from "./krpc";
import { missionOps } from "./mission-ops";
import { retro } from "./retro";
import { rover } from "./rover";
import { simsup } from "./simsup";
import { surgeon } from "./surgeon";
import { switchboard } from "./switchboard";
import { switches } from "./switches";

/**
 * Every feature of the app: adding one is a folder here and a line in this list. The order is the order of the panels
 * in the palette (within a category), the LINK dialog's sections, and the keyboard schemes (the first is the default).
 */
export const FEATURES: readonly FeatureModule[] = [
  krpc,
  instruments,
  camera,
  switches,
  flight,
  capcom,
  booster,
  guido,
  fido,
  retro,
  eecom,
  surgeon,
  switchboard,
  inco,
  rover,
  missionOps,
  simsup,
];
