import { describe, expect, it } from "vitest";
import { NEUTRAL, cruiseThrottle, driveTargets, stepDrive } from "./drive";

describe("drive control", () => {
  it("maps W/S to wheel throttle and A/D to wheel steering with KSP's signs (+1 forward, +1 left)", () => {
    expect(driveTargets(["w"], false)).toEqual({ throttle: 1, steer: 0 });
    expect(driveTargets(["s", "a"], false)).toEqual({ throttle: -1, steer: 1 });
    expect(driveTargets(["d"], false)).toEqual({ throttle: 0, steer: -1 });
  });
  it("cancels opposite keys, applies gentle mode and the motor limit", () => {
    expect(driveTargets(["w", "s", "a", "d"], false)).toEqual({ throttle: 0, steer: 0 });
    expect(driveTargets(["w", "a"], true)).toEqual({ throttle: 0.5, steer: 0.5 });
    expect(driveTargets(["w"], false, 0.4).throttle).toBeCloseTo(0.4);
    expect(driveTargets(["a"], false, 0.4).steer).toBe(1); // the limit is for the motor only
  });
  it("eases throttle in and recentres the steering faster than it turns", () => {
    const s1 = stepDrive(NEUTRAL, { throttle: 1, steer: 1 });
    expect(s1.throttle).toBeCloseTo(0.2);
    expect(s1.steer).toBeCloseTo(0.25);
    const centred = stepDrive({ throttle: 0, steer: 1 }, NEUTRAL);
    expect(centred.steer).toBeCloseTo(0.6);
    let s = s1;
    for (let i = 0; i < 6; i++) s = stepDrive(s, { throttle: 1, steer: 1 });
    expect(s).toEqual({ throttle: 1, steer: 1 });
  });
  it("cruise control pushes below the set speed, eases off above it, and respects the limit", () => {
    expect(cruiseThrottle(8, 2)).toBeGreaterThan(0.9);
    expect(cruiseThrottle(8, 2, 0.5)).toBe(0.5);
    const at = cruiseThrottle(8, 8);
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(0.3);
    expect(cruiseThrottle(8, 12)).toBeLessThan(0);
    expect(cruiseThrottle(8, 30)).toBe(-0.3);
  });
});
