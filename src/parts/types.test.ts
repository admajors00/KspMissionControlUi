import { describe, expect, it } from "vitest";
import { type PartInfo, numberDuplicates, partLabel } from "./types";

const part = (id: string, title: string, tag = ""): PartInfo => ({ id, name: id, title, tag, parentId: null, resources: [] });

describe("part labels without a name-tag mod", () => {
  it("numbers untagged parts that share a title, in part order", () => {
    const out = numberDuplicates([part("a", "Battery"), part("b", "Pod"), part("c", "Battery"), part("d", "Battery", "main-bus")]);
    expect(out.map(partLabel)).toEqual(["Battery #1", "Pod", "Battery #2", "main-bus"]);
  });

  it("leaves unique titles alone", () => {
    expect(numberDuplicates([part("a", "Battery"), part("b", "Pod")]).map(partLabel)).toEqual(["Battery", "Pod"]);
  });
});

describe("cleanTitle", () => {
  it("drops Kerbalism's invisible sort prefix", async () => {
    const { cleanTitle } = await import("./types");
    expect(cleanTitle("<size=1><color=#00000000>07</color></size>Life Support Supply Box, small")).toBe("Life Support Supply Box, small");
  });
  it("keeps visible coloured text and strips other tags", async () => {
    const { cleanTitle } = await import("./types");
    expect(cleanTitle("<b>Z-200</b> <color=#ffaa00ff>Battery</color>")).toBe("Z-200 Battery");
    expect(cleanTitle("Plain Part")).toBe("Plain Part");
  });
});
