import { describe, expect, it } from "vitest";
import type { TelemetryValues } from "../types";
import { TelemachusBodies } from "./TelemachusBodies";

function fakeSource(data: TelemetryValues) {
  const listeners = new Set<(v: TelemetryValues) => void>();
  return {
    subscribe(keys: readonly string[]) {
      setTimeout(() => listeners.forEach((l) => l(Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])))), 0);
      return () => {};
    },
    onValues: (l: (v: TelemetryValues) => void) => (listeners.add(l), () => void listeners.delete(l)),
    subscribedKeys: () => [],
  };
}

describe("TelemachusBodies", () => {
  it("reads each body, its turn, its gravity and its orbit", async () => {
    const data: TelemetryValues = { "b.number": 2, "t.universalTime": 1000 };
    const put = (i: number, v: Record<string, unknown>) => Object.entries(v).forEach(([k, x]) => (data[`b.${k}[${i}]`] = x as never));
    put(0, { name: "Sun", referenceBody: "Sun", radius: 2.6e8, maxAtmosphere: 0, rotationPeriod: 432000, rotationAngle: 5, "o.gravParameter": 1.17e18 });
    put(1, { name: "Mun", referenceBody: "Sun", radius: 200000, maxAtmosphere: 0, rotationPeriod: 100, rotationAngle: 30, "o.gravParameter": 6.5e10 });
    put(1, { "o.sma": 1.2e7, "o.eccentricity": 0, "o.inclination": 2, "o.lan": 3, "o.argumentOfPeriapsis": 4, "o.timeToPe": 90, "o.period": 360 });
    const [sun, mun] = await new TelemachusBodies(fakeSource(data), 50).listBodies();
    expect(sun.orbit).toBeNull();
    expect(sun.mu).toBe(1.17e18);
    expect(mun).toEqual({
      name: "Mun", radius: 200000, atmosphere: undefined, rotation: 100, spin: { ut: 1000, angle: 30 },
      orbit: { body: "Sun", sma: 1.2e7, ecc: 0, inc: 2, lan: 3, argPe: 4, m0: -90, ut: 1000, motion: 1 },
      mu: 6.5e10,
    });
  });
  it("gives nothing without an answer", async () => {
    expect(await new TelemachusBodies(fakeSource({}), 20).listBodies()).toEqual([]);
  });
});
