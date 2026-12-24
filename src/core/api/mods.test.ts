import { describe, expect, it } from "vitest";
import { modForCommand, modInstalled, modTitle } from "./mods";

describe("mods", () => {
  it("reads a.mods flags; unknown counts as missing", () => {
    expect(modInstalled({ vesselview: true }, "vesselview")).toBe(true);
    expect(modInstalled({ vesselview: "True" }, "vesselview")).toBe(true);
    expect(modInstalled({ vesselview: false }, "vesselview")).toBe(false);
    expect(modInstalled(undefined, "vesselview")).toBe(false);
    expect(modInstalled([1, 2], "vesselview")).toBe(false);
  });
  it("knows which commands need a mod", () => {
    expect(modForCommand("mj.prograde")).toBe("mechjeb");
    expect(modForCommand("f.stage")).toBeUndefined();
    expect(modTitle("mechjeb")).toBe("MECHJEB");
    expect(modTitle("newmod")).toBe("NEWMOD");
  });
});
