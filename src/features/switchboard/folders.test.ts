import { describe, expect, it } from "vitest";
import { EMPTY_LAYOUT, addFolder, assignPart, buildFolders, moveFolder, removeFolder, renameFolder, sortParts, toggleFolder } from "./folders";
import type { PartInfo } from "../../../shared/parts/types";

const EC = "ElectricCharge";
const battery = (id: string, tag: string, amount: number): PartInfo => ({ id, name: "battery", title: "Z-200", tag, parentId: null, resources: [{ name: EC, amount, max: 200, enabled: true }] });
const solar: PartInfo = { id: "s", name: "solar", title: "OX-4L", tag: "solar", parentId: null, resources: [], solar: { deployable: true, deployed: true, energyFlow: 1 } };
const pod: PartInfo = { id: "p", name: "pod", title: "Mk1 Pod", tag: "pod", parentId: null, resources: [{ name: EC, amount: 50, max: 50, enabled: true }], wheel: { active: true, broken: false } };
const parts = [pod, battery("a", "bat-A", 150), solar, battery("b", "bat-B", 20)];
const names = (fs: { name: string; parts: PartInfo[] }[]) => fs.map((f) => `${f.name}: ${f.parts.map((p) => p.tag).join(",")}`);

describe("switchboard folders", () => {
  it("groups parts by type automatically, in a fixed order", () => {
    expect(names(buildFolders("power", parts, EMPTY_LAYOUT, [EC], false))).toEqual(["SOLAR PANELS: solar", "BATTERIES: bat-A,bat-B", "REACTION WHEELS: pod"]);
  });

  it("moves parts into custom folders (shown first) and back", () => {
    let l = addFolder(EMPTY_LAYOUT, "main bus", "f1");
    l = assignPart(l, "bat-B", "f1");
    l = assignPart(l, "pod", "f1");
    expect(names(buildFolders("power", parts, l, [EC], false))).toEqual(["main bus: pod,bat-B", "SOLAR PANELS: solar", "BATTERIES: bat-A"]);
    l = assignPart(l, "pod", "auto:");
    expect(names(buildFolders("power", parts, l, [EC], false))[0]).toBe("main bus: bat-B");
  });

  it("keeps empty custom folders so parts can be dropped in; deleting one returns its parts", () => {
    let l = addFolder(EMPTY_LAYOUT, "spare", "f1");
    expect(buildFolders("power", parts, l, [EC], false)[0]).toMatchObject({ name: "spare", parts: [] });
    l = assignPart(l, "bat-A", "f1");
    l = removeFolder(l, "f1");
    expect(l.assign).toEqual({});
    expect(names(buildFolders("power", parts, l, [EC], false))[1]).toBe("BATTERIES: bat-A,bat-B");
  });

  it("renames, reorders and collapses", () => {
    let l = addFolder(addFolder(EMPTY_LAYOUT, "one", "f1"), "two", "f2");
    l = moveFolder(renameFolder(l, "f1", "ONE!"), "f1", 1);
    expect(l.folders.map((f) => f.name)).toEqual(["two", "ONE!"]);
    expect(moveFolder(l, "f2", -1)).toBe(l);
    expect(toggleFolder(l, "auto:batteries").collapsed["auto:batteries"]).toBe(true);
  });

  it("sorts by level (emptiest first), but by name on HARD so levels don't leak", () => {
    expect(sortParts(parts, "level", [EC], false).map((p) => p.tag)).toEqual(["bat-B", "bat-A", "pod", "solar"]);
    expect(sortParts(parts, "level", [EC], true).map((p) => p.tag)).toEqual(["bat-A", "bat-B", "pod", "solar"]);
  });
});
