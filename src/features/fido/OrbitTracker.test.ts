import { describe, expect, it, vi } from "vitest";
import type { OrbitState } from "../../../shared/domain/kepler";
import type { CraftDirectory, CraftInfo, OrbitDirectory } from "../../core/links/types";
import { OrbitTracker } from "./OrbitTracker";

const orbit = { body: "Kerbin", sma: 1 } as OrbitState;
const list = [{ id: "near", packed: false }, { id: "far", packed: true }, { id: "other", packed: true }] as CraftInfo[];

function setUp() {
  let clock = 100_000;
  const asked: string[][] = [];
  const makeDir = () => ({
    listBodies: vi.fn(async () => [{ name: "Kerbin", radius: 1, orbit: null }]),
    craftOrbits: vi.fn(async (ids: readonly string[]) => (asked.push([...ids]), Object.fromEntries(ids.map((i) => [i, orbit])))),
  });
  const session = { dir: makeDir() as OrbitDirectory | null, orbits: () => session.dir, craftDirectory: () => ({ listCraft: async () => list }) as unknown as CraftDirectory };
  const tracker = new OrbitTracker(session, () => clock);
  return { tracker, session, asked, makeDir, later: (ms: number) => (clock += ms) };
}

describe("OrbitTracker", () => {
  it("reads bodies once, and only nearby craft between lists", async () => {
    const { tracker, session, asked, later } = setUp();
    const stop = tracker.watch(["near", "far", "gone"]);
    await new Promise((r) => setTimeout(r, 5)); // the first read, which watching starts
    await tracker.read();
    later(16_000);
    asked.length = 0;
    await tracker.read();
    later(2000);
    await tracker.read();
    stop();
    expect(asked).toEqual([["near", "far"], ["near"]]);
    expect(Object.keys(tracker.store.getState().orbits)).toEqual(["near", "far"]);
    expect(session.dir!.listBodies).toHaveBeenCalledTimes(1);
  });
  it("forgets everything when the link goes, and starts again on the next", async () => {
    const { tracker, session, makeDir } = setUp();
    await tracker.read();
    expect(tracker.store.getState().bodies).toHaveLength(1);
    session.dir = null;
    await tracker.read();
    expect(tracker.store.getState()).toEqual({ bodies: [], craft: [], orbits: {} });
    session.dir = makeDir();
    await tracker.read();
    expect(tracker.store.getState().craft).toHaveLength(3);
  });
  it("keeps going when a read fails", async () => {
    const { tracker, session } = setUp();
    session.dir!.listBodies = async () => Promise.reject(new Error("no game scene"));
    await tracker.read();
    expect(tracker.store.getState().bodies).toEqual([]);
    expect(tracker.store.getState().craft).toHaveLength(3);
  });
});
