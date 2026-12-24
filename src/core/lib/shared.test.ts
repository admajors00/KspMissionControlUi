import { describe, expect, it } from "vitest";
import { SharedRequest } from "./shared";

describe("SharedRequest", () => {
  it("shares a request in flight and its answer for a while, per owner", async () => {
    let t = 0;
    let asked = 0;
    const r = new SharedRequest<number>(1000, () => t);
    const ask = async () => ++asked;
    const a = r.get("s1", ask);
    expect(r.get("s1", ask)).toBe(a);
    await a;
    t = 999;
    expect(await r.get("s1", ask)).toBe(1);
    expect(await r.get("s2", ask)).toBe(2); // another connection
    t = 5000;
    expect(await r.get("s2", ask)).toBe(3);
    r.forget();
    expect(await r.get("s2", ask)).toBe(4);
  });
  it("doesn't keep a failure", async () => {
    const r = new SharedRequest<number>(1000);
    await expect(r.get("s", () => Promise.reject(new Error("x")))).rejects.toThrow();
    expect(await r.get("s", async () => 7)).toBe(7);
  });
});
