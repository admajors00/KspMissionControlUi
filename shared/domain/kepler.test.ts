import { describe, expect, it } from "vitest";
import { meanAnomaly, trueAnomaly } from "./kepler";

describe("time along the orbit", () => {
  it("counts mean anomaly through whole turns", () => {
    expect(meanAnomaly(0, 90)).toBeCloseTo(90, 9);
    expect(meanAnomaly(0.4, 180)).toBeCloseTo(180, 9);
    expect(meanAnomaly(0.4, 400) - meanAnomaly(0.4, 40)).toBeCloseTo(360, 9);
    expect(meanAnomaly(0.4, 90)).toBeLessThan(90); // faster near periapsis
    expect(meanAnomaly(1.7, 50)).toBeCloseTo(-meanAnomaly(1.7, -50), 9);
  });
  it("turns it back into a true anomaly", () => {
    for (const ecc of [0, 0.3, 0.97]) for (const ta of [-170, -20, 0, 5, 90, 179]) expect(trueAnomaly(ecc, meanAnomaly(ecc, ta) + 720)).toBeCloseTo(ta, 6);
    for (const ta of [-100, 0, 30, 120]) expect(trueAnomaly(1.7, meanAnomaly(1.7, ta))).toBeCloseTo(ta, 6);
  });
});
