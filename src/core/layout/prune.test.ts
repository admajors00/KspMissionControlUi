import { describe, expect, it } from "vitest";
import type { TabDef } from "../../../shared/config/model";
import { orphanCopyKeys, panelIds } from "./prune";

describe("pruning saved per-copy settings", () => {
  it("finds the panels in tabs, groups included", () => {
    const tabs = [{ id: "t", name: "T", items: [{ kind: "panel", id: "A", type: "x", span: 4 }, { kind: "group", id: "g", items: [{ kind: "panel", id: "t2:B", type: "x", span: 4 }] }] }] as unknown as TabDef[];
    expect([...panelIds(tabs)]).toEqual(["A", "t2:B"]);
  });
  it("lists only the keys no live panel could have made", () => {
    const live = new Set(["FIDO MAP", "t2:FIDO MAP"]);
    const keys = ["mc.map.FIDO MAP", "mc.map.FIDO MAP:m2", "mc.map.t2:FIDO MAP:m1", "mc.map.GONE", "mc.map.GONE:m1", "mc.cam.FIDO MAP", "mc.ui.v2", "mc.map.t3:FIDO MAP"];
    expect(orphanCopyKeys(keys, ["mc.map.", "mc.cam."], live)).toEqual(["mc.map.GONE", "mc.map.GONE:m1", "mc.map.t3:FIDO MAP"]);
  });
});
