/**
 * A made-up terrain for the mock kRPC server, so the ground track map has continents and seas to draw. It only has to
 * look like a planet: smooth hills from a few waves, seas on the bodies that have them, and dry land under KSC.
 */
const RAD = Math.PI / 180;
const OCEANS = new Set(["Kerbin", "Eve", "Laythe"]);
const KSC = { lat: -0.0972, lon: -74.5577 };

export const mockHasOcean = (body: string) => OCEANS.has(body);

/** A seed per body, so each one gets its own shapes. */
const seedOf = (body: string) => [...body].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7);

/** Metres above sea level at a point; negative under the sea. */
export function mockTerrain(body: string, lat: number, lon: number): number {
  const s = seedOf(body);
  const a = lat * RAD, b = lon * RAD;
  const waves =
    Math.sin(2 * b + s) * Math.cos(1.7 * a + s * 0.3) +
    0.6 * Math.sin(3 * a + b + s * 0.7) +
    0.35 * Math.sin(5 * b - 4 * a + s * 1.3) +
    0.2 * Math.sin(9 * b + 7 * a + s * 2.1);
  if (!OCEANS.has(body)) return Math.round(3000 + 2500 * waves);
  // Ice at the poles, and a coast near KSC so the launch site is on land by the sea
  const pole = Math.max(0, Math.abs(lat) - 70) * 60;
  const d = Math.hypot(lat - KSC.lat, (lon - KSC.lon) * Math.cos(a));
  const home = 1600 * Math.exp(-((d / 12) ** 2));
  return Math.round(1500 * waves - 400 + pole + home);
}

/** Waypoints, as contracts would put them. */
export const MOCK_WAYPOINTS = [
  { name: "Site Alpha-7", body: "Kerbin", lat: 8.4, lon: -60.2 },
  { name: "Crater Rim", body: "Kerbin", lat: -12.9, lon: -95.1 },
  { name: "Mun Arch", body: "Mun", lat: 2.1, lon: 30.5 },
];
