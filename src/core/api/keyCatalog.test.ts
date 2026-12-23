import { describe, expect, it } from "vitest";
import { API_GROUP, buildKeyCatalog, CONSOLE_GROUP, filterKeys } from "./keyCatalog";

const target = { id: "target", title: "TARGET", fields: [{ id: "closest", label: "CLOSEST", format: "dist" }] };

describe("key catalog", () => {
  it("lists computed values, then console keys, then the rest of the live catalog, each key once", () => {
    const all = buildKeyCatalog([target], [
      { apistring: "v.altitude", name: "Altitude" },
      { apistring: "x.custom", name: "Some mod value", units: "DISTANCE" },
      { apistring: "f.stage", name: "Stage", isAction: true },
    ]);
    expect(all[0]).toEqual({ key: "@target.closest", label: "CLOSEST", format: "dist", unit: undefined, group: "COMPUTED: TARGET" });
    expect(all.filter((e) => e.key === "v.altitude")).toEqual([expect.objectContaining({ group: CONSOLE_GROUP })]);
    expect(all.at(-1)).toEqual({ key: "x.custom", label: "SOME MOD VALUE", format: "dist", group: API_GROUP });
    expect(all.some((e) => e.key === "f.stage")).toBe(false);
  });

  it("finds entries by every word typed, in the key or the name", () => {
    const all = buildKeyCatalog([target], []);
    expect(filterKeys(all, "").length).toBe(all.length);
    expect(filterKeys(all, "closest").map((e) => e.key)).toEqual(["@target.closest"]);
    expect(filterKeys(all, "ALT v.").some((e) => e.key === "v.altitude")).toBe(true);
    expect(filterKeys(all, "no such thing")).toEqual([]);
  });
});
