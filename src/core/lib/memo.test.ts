import { describe, expect, it } from "vitest";
import { LastAnswer } from "./memo";

describe("LastAnswer", () => {
  it("works again only when the key changes", () => {
    let n = 0;
    const m = new LastAnswer<number>();
    expect(m.get("a", () => ++n)).toBe(1);
    expect(m.get("a", () => ++n)).toBe(1);
    expect(m.get("b", () => ++n)).toBe(2);
    expect(m.get("a", () => ++n)).toBe(3);
  });
});
