/** The stock system for the mocks: orbits (angles in degrees, mean anomaly in radians at UT 0) and gravity. */
import { BODIES } from "../shared/domain/bodies";
import { trueAnomaly } from "../shared/domain/kepler";

const DEG = 180 / Math.PI;

/** parent, semi-major axis, eccentricity, inclination, argument of periapsis, ascending node, mean anomaly at UT 0 */
const ORBITS: Record<string, [string, number, number, number, number, number, number]> = {
  Moho: ["Sun", 5263138304, 0.2, 7, 15, 70, 3.14],
  Eve: ["Sun", 9832684544, 0.01, 2.1, 0, 15, 3.14],
  Gilly: ["Eve", 31500000, 0.55, 12, 10, 80, 0.9],
  Kerbin: ["Sun", 13599840256, 0, 0, 0, 0, 3.14],
  Mun: ["Kerbin", 12000000, 0, 0, 0, 0, 1.7],
  Minmus: ["Kerbin", 47000000, 0, 6, 38, 78, 0.9],
  Duna: ["Sun", 20726155264, 0.051, 0.06, 0, 135.5, 3.14],
  Ike: ["Duna", 3200000, 0.03, 0.2, 0, 0, 1.7],
  Dres: ["Sun", 40839348203, 0.145, 5, 90, 280, 3.14],
  Jool: ["Sun", 68773560320, 0.05, 1.304, 0, 52, 0.1],
  Laythe: ["Jool", 27184000, 0, 0, 0, 0, 3.14],
  Vall: ["Jool", 43152000, 0, 0, 0, 0, 0.9],
  Tylo: ["Jool", 68500000, 0, 0.025, 0, 0, 3.14],
  Bop: ["Jool", 128500000, 0.235, 15, 25, 10, 0.9],
  Pol: ["Jool", 179890000, 0.171, 4.25, 15, 2, 0.9],
  Eeloo: ["Sun", 90118820000, 0.26, 6.15, 260, 50, 3.14],
};
/** Stock gravitational parameters (m³/s²). */
const GM: Record<string, number> = {
  Sun: 1.1723328e18, Moho: 1.6860938e11, Eve: 8.1717302e12, Gilly: 8289449.8, Kerbin: 3.5316e12, Mun: 6.5138398e10, Minmus: 1.7658e9,
  Duna: 3.0136321e11, Ike: 1.8568369e10, Dres: 2.1484489e10, Jool: 2.82528e14, Laythe: 1.962e12, Vall: 2.074815e11, Tylo: 2.82528e12,
  Bop: 2.4868349e9, Pol: 7.2170208e8, Eeloo: 7.4410815e10,
};

export const mockGM = (name: string) => GM[name] ?? 1e10;
export const mockBody = (name: string) => BODIES[name === "Sun" ? "Kerbol" : name];

/** A body's orbit now, or null for the star. */
export function mockBodyOrbit(name: string, ut: number) {
  const o = ORBITS[name];
  if (!o) return null;
  const [parent, sma, ecc, inc, argPe, lan, m0] = o;
  const period = 2 * Math.PI * Math.sqrt(sma ** 3 / mockGM(parent));
  const m = (m0 * DEG + (360 * ut) / period) % 360;
  return { parent, sma, ecc, inc, argPe, lan, period, meanAnomaly: m, timeToPe: ((360 - m) / 360) * period, trueAnomaly: trueAnomaly(ecc, m) };
}
