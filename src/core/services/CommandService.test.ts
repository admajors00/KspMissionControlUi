import { describe, expect, it } from "vitest";
import { interpretResult } from "./CommandService";

describe("interpretResult", () => {
  it("reads f.* and mj.* numbers as status codes", () => {
    expect(interpretResult("f.stage", 0)).toEqual({ ok: true, detail: "RET 0" });
    expect(interpretResult("f.stage", 2).ok).toBe(false);
    expect(interpretResult("mj.prograde", 5)).toEqual({ ok: false, detail: "MECHJEB NOT INSTALLED" });
    expect(interpretResult("f.stage", 99)).toEqual({ ok: false, detail: "CODE 99" });
  });
  it("takes any other answer as acknowledged", () => {
    expect(interpretResult("t.timeWarp[2]", 2).ok).toBe(true);
    expect(interpretResult("o.addManeuverNode[1]", false).ok).toBe(true);
    expect(interpretResult("f.stage", undefined)).toEqual({ ok: true, detail: "SENT" });
  });
});
