import { describe, expect, it } from "vitest";
import type { CommandResult, TelemetryValues } from "../types";
import { TelemachusTargets, readOnce } from "./TelemachusTargets";

/** A fake Telemachus: answers subscribed keys from `data` on the next tick, records commands. */
function fakeLink(data: TelemetryValues, runResult: Partial<CommandResult> = {}) {
  const listeners = new Set<(v: TelemetryValues) => void>();
  const live = new Set<string>();
  const ran: string[] = [];
  return {
    ran,
    live,
    subscribe(keys: readonly string[]) {
      keys.forEach((k) => live.add(k));
      setTimeout(() => {
        const v: TelemetryValues = {};
        for (const k of keys) if (k in data) v[k] = data[k];
        listeners.forEach((l) => l(v));
      }, 0);
      return () => keys.forEach((k) => live.delete(k));
    },
    onValues(l: (v: TelemetryValues) => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    subscribedKeys: () => [...live],
    async run(command: string): Promise<CommandResult> {
      ran.push(command);
      return { command, value: true, ...runResult };
    },
  };
}

describe("TelemachusTargets", () => {
  it("lists bodies by name, sorted, with Telemachus's body index as the id", async () => {
    const link = fakeLink({ "b.number": 3, "b.name[0]": "Sun", "b.name[1]": "Kerbin", "b.name[2]": "Mun" });
    const list = await new TelemachusTargets(link).listTargets();
    expect(list.map((t) => [t.name, t.id, t.kind])).toEqual([
      ["Kerbin", "body:1", "body"],
      ["Mun", "body:2", "body"],
      ["Sun", "body:0", "body"],
    ]);
    expect(link.live.size).toBe(0); // let go of every key
  });

  it("sets a body target by index, and refuses vessels", async () => {
    const link = fakeLink({});
    const tt = new TelemachusTargets(link);
    await tt.setTarget("body:2");
    expect(link.ran).toEqual(["tar.setTargetBody[2]"]);
    await expect(tt.setTarget("vessel:9")).rejects.toThrow(/kRPC/);
    await expect(new TelemachusTargets(fakeLink({}, { error: "LINK DOWN" })).setTarget("body:1")).rejects.toThrow("LINK DOWN");
  });

  it("gives up after the timeout with what it has", async () => {
    const link = fakeLink({ a: 1 });
    expect(await readOnce(link, ["a", "b"], 30)).toEqual({ a: 1 });
    expect(link.live.size).toBe(0);
    expect(await new TelemachusTargets(fakeLink({}), 30).listTargets()).toEqual([]);
  });
});
