import { describe, expect, it } from "vitest";
import { CMD, K } from "../../core/api/keys";
import { CommandLog } from "../../core/services/CommandLog";
import { TelemetryCache } from "../../core/services/TelemetryCache";
import { LOOKAHEAD, WARP_LEAD, burnTime, nodesOf, warpIndexFor, warpTarget } from "./warpTo";
import { WarpToNode } from "./WarpToNode";

/** Two stages as Telemachus gives them: a 300 kN, Isp 330 s stage of 700 m/s, then a 125 kN, Isp 355 s one. */
const STAGES = [
  { stage: 9, thrustVac: 300, ispVac: 330, startMass: 38.67, deltaVVac: 697.67, burnTime: 80.9 },
  { stage: 8, thrustVac: 0, ispVac: 0, startMass: 29.68, deltaVVac: 0, burnTime: 0 },
  { stage: 5, thrustVac: 125, ispVac: 355, startMass: 19.74, deltaVVac: 2516.8, burnTime: 283 },
];

describe("burn time", () => {
  it("is the stage's own burn time when the burn uses all of it", () => {
    expect(burnTime(STAGES, 697.67)).toBeCloseTo(80.9, 0);
  });
  it("carries on into the next stage that has thrust", () => {
    expect(burnTime(STAGES, 697.67 + 2516.8)).toBeCloseTo(80.9 + 283, -1);
    expect(burnTime(STAGES, 1000)).toBeGreaterThan(80.9);
  });
  it("is nothing without stage figures", () => {
    expect(burnTime(undefined, 500)).toBe(0);
    expect(burnTime([{ stage: 1 }], 500)).toBe(0);
  });
});

describe("where to stop", () => {
  const nodes = [
    { UT: 5000, deltaV: [0, 0, 100] },
    { UT: 2000, deltaV: [30, 40, 0] },
  ];
  it("reads the nodes' times and Δv", () => {
    expect(nodesOf(nodes)).toEqual([
      { ut: 5000, dv: 100 },
      { ut: 2000, dv: 50 },
    ]);
  });
  it("stops before the next node, by half its burn and the lead", () => {
    const t = warpTarget(nodes, STAGES, 1000)!;
    expect(t.node).toBe(2000);
    expect(t.ut).toBeCloseTo(2000 - burnTime(STAGES, 50) / 2 - WARP_LEAD, 6);
    expect(warpTarget(nodes, undefined, 1000)!.ut).toBe(2000 - WARP_LEAD);
  });
  it("has nowhere to go once inside the lead, or with no node ahead", () => {
    expect(warpTarget(nodes, undefined, 5000 - WARP_LEAD + 1)).toBeUndefined();
    expect(warpTarget([], undefined, 0)).toBeUndefined();
  });
  it("warps as fast as can't overshoot in the lookahead, slower as it gets close", () => {
    expect(warpIndexFor(1e9)).toBe(7);
    expect(warpIndexFor(100000 * LOOKAHEAD)).toBe(6);
    expect(warpIndexFor(5 * LOOKAHEAD + 1)).toBe(1);
    expect(warpIndexFor(1)).toBe(0);
  });
});

describe("warping to the node", () => {
  function setUp(values: Record<string, unknown>) {
    const telemetry = new TelemetryCache();
    const log = new CommandLog(telemetry);
    const sent: string[] = [];
    const commands = {
      send: (c: string) => {
        log.add("up", c);
        sent.push(c);
        return Promise.resolve(true);
      },
    };
    telemetry.receive(values as never);
    const warp = new WarpToNode(telemetry, { subscribe: () => () => {} }, commands, log);
    return { telemetry, log, sent, warp, put: (v: Record<string, unknown>) => telemetry.receive(v as never) };
  }
  const far = { [K.ut]: 0, [K.warpIndex]: 0, [K.nodes]: [{ UT: 1e7, deltaV: [0, 0, 10] }], [K.dvStages]: [] };

  it("goes as fast as it may, slows down tier by tier, and stops before the node", () => {
    const { sent, warp, put } = setUp(far);
    warp.start();
    expect(sent).toEqual([`${CMD.timeWarp}[7]`]);
    put({ [K.warpIndex]: 7, [K.ut]: 1e7 - 30 - 5e5 });
    expect(sent.at(-1)).toBe(`${CMD.timeWarp}[6]`);
    put({ [K.warpIndex]: 6, [K.ut]: 1e7 - 30 - 60 });
    expect(sent.at(-1)).toBe(`${CMD.timeWarp}[1]`);
    put({ [K.warpIndex]: 1, [K.ut]: 1e7 - 30 - 40 }); // too close for 5×: the rest at 1×
    expect(sent.at(-1)).toBe(`${CMD.timeWarp}[0]`);
    expect(warp.store.getState()).toMatchObject({ warping: false, ended: "ARRIVED" });
  });

  it("gives up when someone else changes the warp, here or in the game", () => {
    const here = setUp(far);
    here.warp.start();
    here.log.add("up", `${CMD.timeWarp}[0]`); // WARP STOP
    expect(here.warp.store.getState()).toMatchObject({ warping: false, ended: "WARP CHANGED" });

    const game = setUp(far);
    game.warp.start();
    game.put({ [K.warpIndex]: 7 }); // got there
    game.put({ [K.warpIndex]: 3, [K.ut]: 10 }); // and someone slowed it in KSP
    expect(game.warp.store.getState()).toMatchObject({ warping: false, ended: "WARP CHANGED" });
    expect(game.sent).toEqual([`${CMD.timeWarp}[7]`]);
  });

  it("waits for a rate KSP won't give yet (too low to warp so fast), without asking again", () => {
    const { sent, warp, put } = setUp(far);
    warp.start();
    put({ [K.warpIndex]: 4, [K.ut]: 5 });
    put({ [K.warpIndex]: 4, [K.ut]: 10 });
    expect(warp.store.getState().warping).toBe(true);
    expect(sent).toEqual([`${CMD.timeWarp}[7]`]);
  });

  it("stops when the node is deleted, and when cancelled", () => {
    const gone = setUp(far);
    gone.warp.start();
    gone.put({ [K.nodes]: [] });
    expect(gone.warp.store.getState()).toMatchObject({ warping: false, ended: "NO NODE AHEAD" });
    expect(gone.sent.at(-1)).toBe(`${CMD.timeWarp}[0]`);

    const stop = setUp(far);
    stop.warp.start();
    stop.warp.cancel();
    expect(stop.warp.store.getState()).toMatchObject({ warping: false, ended: "CANCELLED" });
    expect(stop.sent).toEqual([`${CMD.timeWarp}[7]`, `${CMD.timeWarp}[0]`]);
  });
});
