import { describe, expect, it } from "vitest";
import { chosenCraft, parseSavedCraft, toggleCraft } from "./craftChoice";
import type { CraftInfo } from "./types";

const craft = (id: string, name = id) => ({ id, name }) as CraftInfo;

describe("chosen craft", () => {
  const list = [craft("1", "Relay"), craft("2", "Relay"), craft("3", "Station")];
  it("finds choices by id, and by name once ids have changed", () => {
    expect(chosenCraft([{ id: "2", name: "Relay" }], list)).toEqual([list[1]]);
    expect(chosenCraft([{ id: "9", name: "Station" }], list)).toEqual([list[2]]);
    expect(chosenCraft([{ id: "3", name: "Relay" }], list)).toEqual([list[0]]); // id now means another craft
    expect(chosenCraft([{ id: "8", name: "Relay" }, { id: "9", name: "Relay" }], list)).toEqual([list[0], list[1]]);
    expect(chosenCraft([{ id: "9", name: "Gone" }], list)).toEqual([]);
  });
  it("shows and hides one, remembering craft that aren't flying now", () => {
    const gone = { id: "9", name: "Gone" };
    const on = toggleCraft([gone], list, list[0]);
    expect(on).toEqual([{ id: "1", name: "Relay" }, gone]);
    expect(toggleCraft(on, list, list[0])).toEqual([gone]);
  });
  it("cleans saved choices", () => {
    expect(parseSavedCraft(null)).toEqual([]);
    expect(parseSavedCraft([null, { id: "1", name: "A", x: 1 }, { id: 2 }])).toEqual([{ id: "1", name: "A" }]);
  });
});
