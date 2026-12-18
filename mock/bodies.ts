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
const GM: Record<string, number> = { Sun: 1.1723328e18, Kerbin: 3.5316e12, Eve: 8.1717302e12, Duna: 3.0136321e11, Jool: 2.82528e14 };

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
