import { describe, expect, it } from "vitest";
import { packInt16, packUint8, unpackInt16, unpackUint8 } from "./packed";

describe("packed number lists", () => {
  it("round-trips 16-bit and 8-bit lists, rounding and clamping", () => {
    const heights = [0, 1.4, -7, 6764.2, -40000, 40000];
    expect(unpackInt16(packInt16(heights), heights.length)).toEqual([0, 1, -7, 6764, -32768, 32767]);
    expect(unpackUint8(packUint8([0, 3, 255]), 3)).toEqual([0, 3, 255]);
  });
  it("refuses text of the wrong length or that isn't base64", () => {
    expect(unpackInt16(packInt16([1, 2]), 3)).toBeNull();
    expect(unpackUint8("not base64!", 3)).toBeNull();
  });
  it("packs a whole terrain grid in about a quarter of its JSON", () => {
    const grid = Array.from({ length: 7200 }, (_, i) => Math.sin(i) * 3000 + 0.123456);
    expect(packInt16(grid).length).toBeLessThan(JSON.stringify(grid).length / 4);
  });
});
