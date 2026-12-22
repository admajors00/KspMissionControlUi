import { describe, expect, it } from "vitest";
import { parseSourceKey, sourceKey } from "./dataLink";
import { addModule, modulesOf, moveModule, removeModule, sameModules, sanitizeModules, updateModule, withIds, withModules, withoutModules } from "./modules";

describe("module lists", () => {
  it("gives every module a unique id", () => {
    expect(withIds([{ kind: "a" }, { kind: "b", id: "m0" }, { kind: "c", id: "x" }, { kind: "d", id: "x" }]).map((m) => m.id)).toEqual(["m0", "m1", "x", "m2"]);
  });

  it("keeps only usable saved modules, and tells a missing list from an empty one", () => {
    expect(sanitizeModules(undefined)).toBeNull();
    expect(sanitizeModules({})).toBeNull();
    expect(sanitizeModules([])).toEqual([]);
    expect(sanitizeModules([null, 3, { kind: "" }, { kind: "list", title: "", config: [] }, { id: 7, kind: "chart", title: "T", config: { a: 1 } }])).toEqual([
      { id: "m0", kind: "list" },
      { id: "m1", kind: "chart", title: "T", config: { a: 1 } },
    ]);
  });

  it("follows the preset until the panel has its own list", () => {
    const preset = (saved: Record<string, unknown>) => [{ kind: "text", config: { text: String(saved.text ?? "") } }];
    expect(modulesOf(undefined, preset)).toEqual([{ id: "m0", kind: "text", config: { text: "" } }]);
    expect(modulesOf({ text: "hi" }, preset)).toEqual([{ id: "m0", kind: "text", config: { text: "hi" } }]);
    expect(modulesOf({ text: "hi", modules: [] }, preset)).toEqual([]);
  });

  it("saves a list beside the old settings and removes it again", () => {
    const cfg = withModules({ text: "hi" }, [{ id: "m0", kind: "x" }]);
    expect(cfg).toEqual({ text: "hi", modules: [{ id: "m0", kind: "x" }] });
    expect(withoutModules(cfg)).toEqual({ text: "hi" });
    expect(withoutModules({ modules: [] })).toBeUndefined();
  });

  it("adds, moves, edits and removes modules", () => {
    let { mods, id } = addModule([], "a");
    ({ mods } = addModule(mods, "b", { n: 1 }));
    expect(id).toBe("m0");
    mods = moveModule(mods, "m0", 1);
    expect(mods.map((m) => m.kind)).toEqual(["b", "a"]);
    expect(moveModule(mods, "m0", 1)).toEqual(mods);
    mods = updateModule(mods, "m1", { title: "HEAD", config: { k: 2 } });
    expect(mods[0]).toEqual({ id: "m1", kind: "b", title: "HEAD", config: { n: 1, k: 2 } });
    mods = updateModule(mods, "m1", { title: "" });
    expect(mods[0].title).toBeUndefined();
    expect(removeModule(mods, "m1").map((m) => m.id)).toEqual(["m0"]);
    expect(sameModules(mods, structuredClone(mods))).toBe(true);
  });
});

describe("data links", () => {
  it("tells source fields from telemetry keys", () => {
    expect(parseSourceKey("v.altitude")).toBeNull();
    expect(parseSourceKey("@target.closest")).toEqual({ source: "target", field: "closest" });
    expect(parseSourceKey("@target.")).toBeNull();
    expect(parseSourceKey("@.x")).toBeNull();
    expect(sourceKey("link", "ok")).toBe("@link.ok");
  });
});
