import type { SpaceCenter } from "@krpc-org/krpc";
import { describe, expect, it } from "vitest";
import { KrpcPartsReader } from "./krpcParts";

/** A one-part craft with one tank, counting the calls made to it. */
function fakeCraft() {
  const calls: string[] = [];
  const state = { amount: 50, max: 100, enabled: true };
  const ask = <T>(name: string, v: () => T) => async () => (calls.push(name), v());
  const resource = { getName: ask("name", () => "LiquidFuel"), getAmount: ask("amount", () => state.amount), getMax: ask("max", () => state.max), getEnabled: ask("enabled", () => state.enabled), setEnabled: async (on: boolean) => void (state.enabled = on) };
  const none = async () => null;
  const part = {
    id: "p1",
    getName: ask("partName", () => "tank"),
    getTitle: ask("title", () => "Tank"),
    getTag: async () => Promise.reject(new Error("no tags")),
    getParent: none,
    getResources: async () => ({ getAll: async () => [resource] }),
    getReactionWheel: none, getEngine: none, getSolarPanel: none, getAntenna: none, getRadiator: none, getLight: none, getResourceConverter: none, getResourceDrain: none,
    getModules: async () => [],
  };
  const vessel = { getParts: async () => ({ getAll: async () => [part] }) };
  const reader = new KrpcPartsReader(vessel as unknown as SpaceCenter.Vessel, (o) => (o as { id: string }).id, {} as SpaceCenter.Service);
  return { reader, calls, state };
}

describe("kRPC parts reader", () => {
  it("reads amounts every time, and the rest every 4th read or after a command", async () => {
    const { reader, calls, state } = fakeCraft();
    const reads = async () => {
      calls.length = 0;
      const parts = await reader.readParts();
      return { parts, asked: [...calls] };
    };
    expect((await reads()).asked).toEqual(expect.arrayContaining(["amount", "max", "enabled"]));
    state.amount = 40;
    state.max = 200; // a change the in-between reads don't see
    const between = await reads();
    expect(between.asked).toEqual(["amount"]);
    expect(between.parts[0].resources[0]).toMatchObject({ amount: 40, max: 100 });
    await reads();
    await reads();
    expect((await reads()).parts[0].resources[0]).toMatchObject({ max: 200 }); // the 5th: a full read
    await reader.apply({ op: "flow", part: "p1", resource: "LiquidFuel", enabled: false });
    expect((await reads()).parts[0].resources[0]).toMatchObject({ enabled: false });
  });
});
