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
  // hills of many sizes in many directions (not one regular wave), down to a few kilometres across
  let rough = 0;
  for (let k = 0; k < 7; k++) {
    const f = 6 * 1.9 ** k, dir = s * 0.37 + k * 2.39, amp = 520 / 1.75 ** k;
    rough += amp * Math.sin(f * (a * Math.cos(dir) + b * Math.sin(dir)) + s + k * 1.7) * Math.sin(f * 0.83 * (a * Math.sin(dir) - b * Math.cos(dir)) + k);
  }
  if (!OCEANS.has(body)) return Math.round(3000 + 2500 * waves + 2 * rough);
  // Ice at the poles, and a coast near KSC so the launch site is on land by the sea
  const pole = Math.max(0, Math.abs(lat) - 70) * 60;
  const d = Math.hypot(lat - KSC.lat, (lon - KSC.lon) * Math.cos(a));
  const home = 1600 * Math.exp(-((d / 12) ** 2));
  const land = 1500 * waves - 400 + pole + home;
  return Math.round(land + rough * Math.min(1, Math.max(0.2, land / 1500)));
}

/** The biome at a point, from the height and latitude, in the game's style of names. */
export function mockBiome(body: string, lat: number, lon: number): string {
  const h = mockTerrain(body, lat, lon);
  if (Math.abs(lat) > 72) return "Ice Caps";
  if (OCEANS.has(body)) {
    if (h < -900) return "Water";
    if (h < 0) return "Shallows";
    if (h < 120) return "Shores";
    if (h > 2600) return "Mountains";
    if (h > 1500) return "Highlands";
    return Math.abs(lat) < 25 && Math.sin((lon + 30) * RAD * 2) > 0.4 ? "Deserts" : "Grasslands";
  }
  if (h > 6000) return "Highlands";
  if (h < 1500) return "Lowlands";
  return Math.sin(lat * RAD * 9 + lon * RAD * 7) > 0.6 ? "Craters" : "Midlands";
}

/** Waypoints, as contracts would put them. */
export const MOCK_WAYPOINTS = [
  { name: "Site Alpha-7", body: "Kerbin", lat: 8.4, lon: -60.2 },
  { name: "Crater Rim", body: "Kerbin", lat: -12.9, lon: -95.1 },
  { name: "Mun Arch", body: "Mun", lat: 2.1, lon: 30.5 },
];
