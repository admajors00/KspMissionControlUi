import { describe, expect, it } from "vitest";
import { BUILTIN_TABS } from "./builtin";
import { migrateV1 } from "./migrate";
import {
  type Item,
  type TabDef,
  addTab,
  allItems,
  copyItemToTab,
  duplicateItem,
  duplicateTab,
  findItem,
  groupItems,
  moveItem,
  moveVertically,
  normalizeStacks,
  placeVertically,
  moveTab,
  removeTab,
  sanitizeConfig,
  sanitizeTabs,
  ungroup,
  updateItem,
  updateTab,
} from "../../../shared/config/model";

const P = (id: string, span = 4): Item => ({ id, kind: "panel", type: "caution", span });
const tabs = (): TabDef[] => [
  { id: "a", name: "A", sub: "", items: [P("p1"), P("p2"), { id: "g1", kind: "group", span: 12, title: "G", frame: true, items: [P("p3"), P("p4")] }] },
  { id: "b", name: "B", sub: "", items: [P("p5")] },
];
const ids = (t: TabDef[], tab: string) => t.find((x) => x.id === tab)!.items.map((i) => (i.kind === "group" ? `${i.id}[${i.items.map((c) => c.id).join(",")}]` : i.id));

describe("layout model", () => {
  it("moves within a list, into and out of groups, and to another tab, without touching the input", () => {
    const t = tabs();
    const before = JSON.stringify(t);
    expect(ids(moveItem(t, "p1", { tab: "a", index: 2 }), "a")).toEqual(["p2", "p1", "g1[p3,p4]"]);
    expect(ids(moveItem(t, "p1", { tab: "a", group: "g1", index: 1 }), "a")).toEqual(["p2", "g1[p3,p1,p4]"]);
    expect(ids(moveItem(t, "p3", { tab: "a", index: 0 }), "a")).toEqual(["p3", "p1", "p2", "g1[p4]"]);
    const moved = moveItem(t, "g1", { tab: "b" });
    expect(ids(moved, "b")).toEqual(["p5", "g1[p3,p4]"]);
    expect(ids(moved, "a")).toEqual(["p1", "p2"]);
    expect(JSON.stringify(t)).toBe(before);
  });

  it("refuses to put a group inside itself", () => {
    const t = tabs();
    expect(moveItem(t, "g1", { tab: "a", group: "g1" })).toBe(t);
  });

  it("duplicates and copies with fresh ids (a group's children too)", () => {
    const t = tabs();
    const { tabs: d, copyId } = duplicateItem(t, "g1");
    const copy = findItem(d, copyId!)!.item;
    expect(copy.kind).toBe("group");
    expect(allItems([copy]).map((i) => i.id)).not.toContain("p3");
    expect(new Set(allItems(d.flatMap((x) => x.items)).map((i) => i.id)).size).toBe(allItems(d.flatMap((x) => x.items)).length);
    const c = copyItemToTab(t, "p1", "b");
    expect(c[1].items).toHaveLength(2);
    expect(c[1].items[1].id).not.toBe("p1");
  });

  it("groups items that share a container and ungroups them back in place", () => {
    const { tabs: g, groupId } = groupItems(tabs(), ["p2", "p1"]);
    expect(ids(g, "a")).toEqual([`${groupId}[p1,p2]`, "g1[p3,p4]"]);
    expect(ids(ungroup(g, groupId!), "a")).toEqual(["p1", "p2", "g1[p3,p4]"]);
  });

  it("updates only the fields an item kind has, clamping sizes", () => {
    const t = updateItem(tabs(), "p1", { span: 40, height: 5, title: "X", frame: false });
    const it = findItem(t, "p1")!.item;
    expect(it).toMatchObject({ span: 12, height: 40, title: "X" });
    expect("frame" in it).toBe(false);
    expect("height" in findItem(updateItem(t, "p1", { height: undefined }), "p1")!.item).toBe(false);
  });

  it("adds, renames, restricts, reorders, duplicates and removes tabs (never the last)", () => {
    let t = tabs();
    const r = addTab(t, "Payload ops");
    expect(r.id).toBe("payload-ops");
    t = updateTab(r.tabs, "payload-ops", { name: "payload", sub: "science", roles: ["PAYLOAD"] });
    expect(t[2]).toMatchObject({ name: "PAYLOAD", sub: "SCIENCE", roles: ["PAYLOAD"] });
    expect(moveTab(t, "payload-ops", 0)[0].id).toBe("payload-ops");
    const dup = duplicateTab(t, "a");
    expect(dup.tabs[1]).toMatchObject({ id: "a-copy", name: "A 2" });
    expect(dup.tabs[1].items[0].id).not.toBe("p1");
    expect(removeTab([t[0]], "a")).toHaveLength(1);
  });

  it("the factory layout has unique ids (so the default file is stable)", () => {
    const ids = BUILTIN_TABS.flatMap((t) => allItems(t.items).map((i) => i.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("sanitizes: drops junk, fixes duplicate ids, keeps unknown panel types", () => {
    const t = sanitizeTabs([{ id: "x", name: "x", items: [P("d"), P("d"), { kind: "bogus" }, { kind: "panel", type: "from-the-future", span: 99 }] }]);
    expect(t[0].name).toBe("X");
    expect(t[0].items).toHaveLength(3);
    expect(new Set(t[0].items.map((i) => i.id)).size).toBe(3);
    expect(t[0].items[2]).toMatchObject({ type: "from-the-future", span: 12 });
    expect(() => sanitizeTabs([])).toThrow();
    expect(sanitizeConfig({ tabs: BUILTIN_TABS }).roles.length).toBeGreaterThan(1);
  });
});

describe("above / below (stacks)", () => {
  const stackIds = (t: TabDef[], tab: string) =>
    t.find((x) => x.id === tab)!.items.map((i) => (i.kind === "group" ? `${i.layout === "stack" ? "S" : i.id}(${i.span})[${i.items.map((c) => `${c.id}:${c.span}`).join(",")}]` : `${i.id}:${i.span}`));

  it("dropping on a top/bottom edge stacks the two where the target was, at the target's width", () => {
    const t = tabs();
    t[0].items[1].span = 6;
    const below = normalizeStacks(moveVertically(t, "p1", "p2", "below"));
    expect(stackIds(below, "a")).toEqual(["S(6)[p2:6,p1:6]", "g1(12)[p3:4,p4:4]"]);
    const above = normalizeStacks(moveVertically(t, "p5", "p2", "above"));
    expect(stackIds(above, "a")).toEqual(["p1:4", "S(6)[p5:6,p2:6]", "g1(12)[p3:4,p4:4]"]);
    expect(above.find((x) => x.id === "b")!.items).toEqual([]);
  });

  it("dropping on an item already in a stack joins that stack", () => {
    let t = normalizeStacks(moveVertically(tabs(), "p1", "p2", "below"));
    t = normalizeStacks(moveVertically(t, "p5", "p2", "below"));
    expect(stackIds(t, "a")[0]).toBe("S(4)[p2:4,p5:4,p1:4]");
  });

  it("a stack left with one item dissolves back into it; stacks never nest", () => {
    let t = normalizeStacks(moveVertically(tabs(), "p1", "p2", "below"));
    t = normalizeStacks(moveItem(t, "p1", { tab: "b" }));
    expect(stackIds(t, "a")).toEqual(["p2:4", "g1(12)[p3:4,p4:4]"]);
    const nested = normalizeStacks([{ id: "x", name: "X", sub: "", items: [{ id: "s1", kind: "group", layout: "stack", frame: false, span: 5, items: [P("a1"), { id: "s2", kind: "group", layout: "stack", frame: false, span: 5, items: [P("a2"), P("a3")] }] }] }]);
    expect(stackIds(nested, "x")).toEqual(["S(5)[a1:4,a2:4,a3:4]"]);
    const same = tabs();
    expect(normalizeStacks(same)).toBe(same);
  });

  it("works inside groups, places new items, refuses onto itself, and resizing a stack resizes its items", () => {
    const t = normalizeStacks(placeVertically(tabs(), P("n1"), "p3", "above"));
    const g = t[0].items[2] as Extract<Item, { kind: "group" }>;
    expect(g.items[0]).toMatchObject({ layout: "stack", items: [{ id: "n1" }, { id: "p3" }] });
    expect(moveVertically(t, "p3", "p3", "below")).toBe(t);
    expect(moveVertically(t, "g1", "p3", "below")).toBe(t);
    const r = updateItem(t, g.items[0].id, { span: 9 });
    expect((findItem(r, g.items[0].id)!.item as Extract<Item, { kind: "group" }>).items.map((c) => c.span)).toEqual([9, 9]);
  });
});

describe("v1 layout migration", () => {
  it("applies order, hidden, widths, edited fields and added panels to the matching tab", () => {
    const out = migrateV1(
      {
        flight: {
          order: ["TRAJECTORY", "FLIGHT DYNAMICS SUMMARY"],
          hidden: ["CAUTION & WARNING"],
          spans: { TRAJECTORY: 6 },
          data: { TRAJECTORY: { title: "TRAJ", fields: [{ key: "v.mach", label: "M", view: "row", format: "num2" }] } },
          custom: [{ id: "abc", kind: "camera", title: "CAM 2", span: 5, fields: [] }],
        },
      },
      BUILTIN_TABS,
    );
    const flight = out.find((t) => t.id === "flight")!;
    expect(flight.items.map((i) => i.id)).toEqual(["TRAJECTORY", "FLIGHT DYNAMICS SUMMARY", "FIDO TV — CAMERA 1", "BOOSTER — STAGING", "custom:abc"]);
    expect(flight.items[0]).toMatchObject({ span: 6, title: "TRAJ", config: { fields: [{ key: "v.mach" }] } });
    expect(flight.items[4]).toMatchObject({ type: "camera", config: { feed: "custom-abc" } });
    expect(out.find((t) => t.id === "capcom")).toEqual(BUILTIN_TABS.find((t) => t.id === "capcom"));
    const capcom = migrateV1({ capcom: { hidden: ["CAUTION & WARNING"] } }, BUILTIN_TABS).find((t) => t.id === "capcom")!;
    expect(capcom.items.map((i) => i.id)).not.toContain("capcom:CAUTION & WARNING");
  });
});
