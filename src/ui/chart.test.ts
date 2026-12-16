import { describe, expect, it } from "vitest";
import { chartWindow } from "./chart";
import { Ring } from "../core/lib/ring";

describe("chartWindow", () => {
  it("pins the first sample to the left edge while the window fills", () => {
    expect(chartWindow(100, 130, 120)).toEqual({ tMin: 100, tMax: 220 });
  });
  it("keeps now at the right edge once full", () => {
    expect(chartWindow(100, 400, 120)).toEqual({ tMin: 280, tMax: 400 });
  });
  it("handles no data", () => {
    expect(chartWindow(undefined, 50, 10)).toEqual({ tMin: 40, tMax: 50 });
  });
});

describe("Ring", () => {
  it("tracks first/last time across wrap-around", () => {
    const r = new Ring(3);
    for (let i = 1; i <= 5; i++) r.push(i, i * 10);
    expect(r.firstT()).toBe(3);
    expect(r.lastT()).toBe(5);
    expect(r.last()).toBe(50);
    const seen: number[] = [];
    r.forEach((t) => seen.push(t));
    expect(seen).toEqual([3, 4, 5]);
  });
});
