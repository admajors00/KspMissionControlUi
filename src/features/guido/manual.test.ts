import { describe, expect, it } from "vitest";
import { ZERO, isZero, keyTargets, stepToward } from "./manual";

describe("keyboard flight control", () => {
  it("maps keys to KSP's control signs", () => {
    expect(keyTargets(["w", "d", "e"], false)).toMatchObject({ pitch: -1, yaw: 1, roll: 1 });
    expect(keyTargets(["i", "j", "h"], false)).toMatchObject({ y: -1, x: 1, z: -1 });
    expect(keyTargets(["k", "l", "n"], false)).toMatchObject({ y: 1, x: -1, z: 1 });
  });
  it("cancels opposite keys and scales rotation in fine mode only", () => {
    expect(keyTargets(["w", "s"], false).pitch).toBe(0);
    expect(keyTargets(["s", "k"], true)).toMatchObject({ pitch: 0.25, y: 1 });
  });
  it("ramps rotation but not translation", () => {
    const t = { ...ZERO, pitch: 1, x: 1 };
    const s1 = stepToward(ZERO, t);
    expect(s1.pitch).toBeCloseTo(0.34);
    expect(s1.x).toBe(1);
    let s = s1;
    for (let i = 0; i < 5; i++) s = stepToward(s, t);
    expect(s.pitch).toBe(1);
    expect(isZero(stepToward(ZERO, ZERO))).toBe(true);
  });
});
