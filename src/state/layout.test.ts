import { describe, expect, it } from "vitest";
import { addCustom, effectiveOrder, hidePanel, movePanel, resizePanel, restorePanel, sanitizeLayouts, setDataOverride, shiftPanel } from "./layout";
import { cycleCamera, mergeCameras } from "../api/cameras";
import { formatField, groupFields, rowText } from "../ui/fields";

const dom = ["A", "B", "C", "D"];

describe("layout reducers", () => {
  it("keeps the default order when nothing is saved", () => {
    expect(effectiveOrder(undefined, dom)).toEqual(dom);
  });
  it("appends panels the saved order doesn't know and drops vanished ones", () => {
    expect(effectiveOrder(["C", "X", "A"], dom)).toEqual(["C", "A", "B", "D"]);
  });
  it("moves forward after the target and backward before it", () => {
    expect(movePanel({}, dom, "A", "C").order).toEqual(["B", "C", "A", "D"]);
    expect(movePanel({}, dom, "D", "B").order).toEqual(["A", "D", "B", "C"]);
  });
  it("shifts past hidden panels", () => {
    const l = hidePanel({}, "B");
    expect(shiftPanel(l, dom, "A", 1).order).toEqual(["B", "C", "A", "D"]);
    expect(shiftPanel(l, dom, "A", -1)).toBe(l);
  });
  it("clamps widths and stores custom widths on the panel", () => {
    expect(resizePanel({}, "A", 20).spans).toEqual({ A: 12 });
    expect(resizePanel({}, "A", 1).spans).toEqual({ A: 3 });
    const l = addCustom({}, { id: "x", kind: "data", title: "T", span: 4, fields: [] });
    expect(resizePanel(l, "custom:x", 6).custom![0].span).toBe(6);
  });
  it("hides, restores and deletes", () => {
    expect(restorePanel(hidePanel({}, "A"), "A").hidden).toEqual([]);
    const l = addCustom({ order: ["A"] }, { id: "x", kind: "camera", title: "CAM", span: 4, fields: [] });
    expect(l.order).toEqual(["A", "custom:x"]);
    const gone = hidePanel(l, "custom:x");
    expect(gone.custom).toEqual([]);
    expect(gone.order).toEqual(["A"]);
  });
  it("sets and clears data overrides", () => {
    const l = setDataOverride({}, "P", { title: "P", fields: [] });
    expect(setDataOverride(l, "P", undefined).data).toEqual({});
  });
  it("sanitizes imported layouts", () => {
    const out = sanitizeLayouts({ flight: { order: ["A", 3], spans: { A: 99 }, custom: [{ id: "q", kind: "bogus" }, { id: "c", kind: "camera", title: "C" }] } });
    expect(out.flight.order).toEqual(["A"]);
    expect(out.flight.spans).toEqual({ A: 12 });
    expect(out.flight.custom!.map((c) => c.id)).toEqual(["c"]);
    expect(() => sanitizeLayouts([])).toThrow();
  });
});

describe("fields", () => {
  it("groups consecutive views and honours newRow", () => {
    const f = (view: "seg" | "row", newRow?: boolean) => ({ key: "k", label: "", view, format: "num0", newRow });
    expect(groupFields([f("seg"), f("seg"), f("seg", true), f("row")]).map((g) => g.items.length)).toEqual([2, 1, 1]);
  });
  it("formats with unit overrides and folds auto units into list rows", () => {
    const dist = { key: "k", label: "", view: "row" as const, format: "dist" };
    expect(formatField(dist, 12345)).toEqual({ value: "12.35", unit: "km" });
    expect(rowText(dist, 12345)).toEqual(["12.35 km", ""]);
    expect(rowText({ ...dist, format: "num2", unit: "kPa" }, 1.234)).toEqual(["1.23", "kPa"]);
  });
});

describe("cameras", () => {
  it("cycles with wrap-around", () => {
    expect(cycleCamera(["a", "b", "c"], "c", 1)).toBe("a");
    expect(cycleCamera(["a", "b", "c"], "a", -1)).toBe("c");
    expect(cycleCamera(["a", "b"], "zz", 1)).toBe("a");
  });
  it("merges manual names without duplicates", () => {
    const m = mergeCameras([{ name: "a", type: "x", url: "" }], ["a", "b"], "http://h");
    expect(m.map((c) => c.name)).toEqual(["a", "b"]);
    expect(m[1].url).toBe("http://h/telemachus/cameras/b");
  });
});

describe("camera labels", async () => {
  const { shortName } = await import("../ui/camera");
  it("strips Telemachus prefixes", () => {
    expect(shortName("RPMCamera-ExtCam1")).toBe("ExtCam1");
    expect(shortName("TelemachusFlightCamera")).toBe("Flight");
    expect(shortName("vesselview")).toBe("vesselview");
  });
});
