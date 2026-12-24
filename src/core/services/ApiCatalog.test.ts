import { describe, expect, it } from "vitest";
import { parseApiEntry } from "./ApiCatalog";

describe("a.api entries", () => {
  it("keeps the fields it knows, of the right types, and drops entries without a key", () => {
    expect(parseApiEntry({ apistring: "v.altitude", name: "Altitude", units: "DISTANCE", plotable: true, extra: 1 })).toEqual({ apistring: "v.altitude", name: "Altitude", units: "DISTANCE", plotable: true, isAction: undefined, category: undefined });
    expect(parseApiEntry({ apistring: "f.stage", name: "Stage", isAction: "yes" })?.isAction).toBeUndefined();
    expect(parseApiEntry({ name: "No key" })).toBeNull();
    expect(parseApiEntry("v.altitude")).toBeNull();
    expect(parseApiEntry(null)).toBeNull();
  });
});
