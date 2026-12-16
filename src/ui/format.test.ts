import { describe, expect, it } from "vitest";
import { fmtDist, fmtDuration, fmtMET, fmtUT } from "./format";
import { Ring } from "../core/lib/ring";

describe("format", () => {
  it("formats distances with SI prefixes", () => {
    expect(fmtDist(512.34)).toEqual(["512.3", "m"]);
    expect(fmtDist(75000)).toEqual(["75.00", "km"]);
    expect(fmtDist(12_000_000)).toEqual(["12.000", "Mm"]);
    expect(fmtDist(undefined)).toEqual(["----", "m"]);
  });
  it("formats MET in Kerbin days", () => {
    expect(fmtMET(21600 + 3661)).toBe("001:01:01:01");
  });
  it("formats durations", () => {
    expect(fmtDuration(12.34)).toBe("12.3s");
    expect(fmtDuration(125)).toBe("2m 05s");
    expect(fmtDuration(NaN)).toBe("----");
  });
  it("formats UT on the Kerbin calendar", () => {
    expect(fmtUT(0)).toBe("Y1 D001 00:00:00");
  });
});

describe("Ring", () => {
  it("keeps the newest N samples in order", () => {
    const r = new Ring(3);
    [1, 2, 3, 4].forEach((v) => r.push(v, v * 10));
    const out: number[] = [];
    r.forEach((_, v) => out.push(v));
    expect(out).toEqual([20, 30, 40]);
    expect(r.last()).toBe(40);
  });
});
