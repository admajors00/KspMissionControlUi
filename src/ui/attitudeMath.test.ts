import { describe, expect, it } from "vitest";
import { angleDiff, bankFromTelemachus, fmtBank, headingTicks, horizonTransform, tiltLevel } from "./attitudeMath";

describe("attitude indicator maths", () => {
  it("converts Telemachus roll (+ left side down) to bank (+ right side down)", () => {
    expect(bankFromTelemachus(10)).toBe(-10);
    expect(fmtBank(bankFromTelemachus(-12))).toBe("12° R");
    expect(fmtBank(3.2)).toBe("3° R");
    expect(fmtBank(-0.2)).toBe("0°");
  });
  it("turns the horizon against the bank and lowers it as the nose rises", () => {
    expect(horizonTransform(10, 20, 3)).toEqual({ rotate: -20, dy: 30 });
    expect(horizonTransform(-5, -15, 3)).toEqual({ rotate: 15, dy: -15 });
  });
  it("flags rollover and steep slopes", () => {
    expect(tiltLevel(5, 10)).toBe("ok");
    expect(tiltLevel(5, -22)).toBe("caution");
    expect(tiltLevel(31, 0)).toBe("warning");
    expect(tiltLevel(0, 40)).toBe("warning");
  });
  it("takes the short way round between angles", () => {
    expect(angleDiff(350, 10)).toBe(20);
    expect(angleDiff(10, 350)).toBe(-20);
  });
  it("labels the heading tape with cardinals and tens", () => {
    const t = headingTicks(0, 30);
    expect(t.find((x) => x.offset === 0)?.label).toBe("N");
    expect(t.find((x) => x.deg === 10)?.label).toBe("01");
    expect(t.find((x) => x.deg === 355)?.label).toBeUndefined();
    expect(headingTicks(92, 30).find((x) => x.deg === 90)?.label).toBe("E");
  });
});
