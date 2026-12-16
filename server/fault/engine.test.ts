import { describe, expect, it } from "vitest";
import type { ArmSpec, MissionEvent } from "../../shared/ops/protocol";
import type { PartCommand, PartInfo } from "../../shared/parts/types";
import { FaultEngine, UNLOADED } from "./engine";
import { defaultScenarios } from "./registry";
import type { CraftTelemetry, GameActions } from "./types";

/** A craft in memory: parts whose switches the engine can work, plus telemetry the test sets. */
class FakeGame implements GameActions {
  applied: PartCommand[] = [];
  tel: CraftTelemetry = { met: 0, situation: "preLaunch", altitude: 70, body: "Kerbin", thrust: 0, ec: 800, ecMax: 1000 };
  list: PartInfo[] = [
    { id: "core", name: "core", title: "Probe core", tag: "core", parentId: null, resources: [{ name: "ElectricCharge", amount: 5, max: 5, enabled: true }], wheel: { active: true, broken: false } },
    { id: "bA", name: "bat", title: "Z-200", tag: "battery-A", parentId: "core", resources: [{ name: "ElectricCharge", amount: 200, max: 200, enabled: true }] },
    { id: "bB", name: "bat", title: "Z-200", tag: "battery-B", parentId: "core", resources: [{ name: "ElectricCharge", amount: 200, max: 200, enabled: true }] },
    { id: "vB", name: "ReleaseValve", title: "FTE-1", tag: "", parentId: "bB", resources: [], drain: { resources: ["ElectricCharge"], active: false } },
    { id: "sol", name: "solar", title: "OX-4L", tag: "solar-1", parentId: "core", resources: [], solar: { deployable: true, deployed: true, energyFlow: 0.7 } },
    { id: "tank", name: "tank", title: "FL-T400", tag: "tank-3", parentId: "core", resources: [{ name: "LiquidFuel", amount: 180, max: 180, enabled: true }, { name: "Oxidizer", amount: 220, max: 220, enabled: true }] },
    { id: "vT", name: "ReleaseValve", title: "FTE-1", tag: "", parentId: "tank", resources: [], drain: { resources: ["LiquidFuel", "Oxidizer"], active: false } },
  ];
  async craftList() {
    return [{ id: "c1", name: "Relay Sat" }];
  }
  loaded = true;
  async parts() {
    return this.loaded ? structuredClone(this.list) : [];
  }
  async telemetry() {
    return { ...this.tel };
  }
  async apply(_craft: string, cmd: PartCommand) {
    this.applied.push(cmd);
    const p = this.list.find((x) => x.id === ("part" in cmd ? cmd.part : ""));
    if (!p) return;
    if (cmd.op === "flow") p.resources.find((r) => r.name === cmd.resource)!.enabled = cmd.enabled;
    if (cmd.op === "solar") p.solar!.deployed = cmd.deployed;
    if (cmd.op === "wheel") p.wheel!.active = cmd.active;
    if (cmd.op === "drain") p.drain!.active = cmd.active;
  }
}

function setup(random = () => 0.5) {
  const game = new FakeGame();
  const log: Omit<MissionEvent, "id" | "at">[] = [];
  let now = 1_000_000;
  const engine = new FaultEngine(defaultScenarios(), () => game, (e) => log.push(e), () => {}, { now: () => now, random });
  const spec = (scenario: string, params: ArmSpec["params"] = {}, trigger: ArmSpec["trigger"] = { kind: "now" }): ArmSpec => ({ scenario, craftId: "c1", craftName: "Relay Sat", params, trigger });
  return { game, log, engine, spec, advance: (ms: number) => (now += ms) };
}

describe("fault engine", () => {
  it("shorts a bank through its drain valve, stops when the team isolates it, clears after 30 s isolated", async () => {
    const { game, engine, spec, advance } = setup();
    const f = engine.arm(spec("battery-short", { part: "bB", rate: 2 }));
    await engine.tick();
    expect(engine.views()[0].phase).toBe("active");
    await engine.tick();
    expect(game.applied).toContainEqual({ op: "drain", part: "vB", resource: "ElectricCharge", active: true, rate: 2 });
    // team isolates battery-B
    await game.apply("c1", { op: "flow", part: "bB", resource: "ElectricCharge", enabled: false });
    await engine.tick();
    expect(engine.views()[0].phase).toBe("isolated");
    expect(game.list.find((p) => p.id === "vB")!.drain!.active).toBe(false);
    // back on the bus: bleeding again
    await game.apply("c1", { op: "flow", part: "bB", resource: "ElectricCharge", enabled: true });
    await engine.tick();
    expect(engine.views()[0].phase).toBe("active");
    await game.apply("c1", { op: "flow", part: "bB", resource: "ElectricCharge", enabled: false });
    await engine.tick();
    advance(31_000);
    await engine.tick();
    expect(engine.views().find((v) => v.id === f.id)!.phase).toBe("cleared");
  });

  it("holds a broken part: the team can't switch it back", async () => {
    const { game, engine, spec, log } = setup();
    engine.arm(spec("solar-jam", { part: "sol" }));
    await engine.tick();
    expect(game.list.find((p) => p.id === "sol")!.solar!.deployed).toBe(false);
    await game.apply("c1", { op: "solar", part: "sol", deployed: true });
    await engine.tick();
    expect(game.list.find((p) => p.id === "sol")!.solar!.deployed).toBe(false);
    expect(log.some((e) => /tried to extend/.test(e.text))).toBe(true);
  });

  it("fires on mission time, on a random time in its window, and on events", async () => {
    const { game, engine, spec } = setup(() => 0.25);
    engine.arm(spec("dead-bank", { part: "bA" }, { kind: "met", met: 100 }));
    engine.arm(spec("wheel-failure", { part: "core" }, { kind: "random", from: 200, to: 600 }));
    engine.arm(spec("solar-jam", { part: "sol" }, { kind: "event", event: { type: "firstBurnAfterOrbit" } }));
    await engine.tick();
    expect(engine.views().map((v) => v.phase)).toEqual(["armed", "armed", "armed"]);
    expect(engine.views()[1].firesAtMet).toBe(300);
    game.tel.met = 150;
    await engine.tick();
    expect(engine.views()[0].phase).toBe("active");
    game.tel.met = 310;
    await engine.tick();
    expect(engine.views()[1].phase).toBe("active");
    game.tel.thrust = 5000; // burning but not yet in orbit
    await engine.tick();
    expect(engine.views()[2].phase).toBe("armed");
    game.tel = { ...game.tel, thrust: 0, situation: "orbiting" };
    await engine.tick();
    game.tel.thrust = 5000;
    await engine.tick();
    expect(engine.views()[2].phase).toBe("active");
  });

  it("picks a scenario and a part that fit the craft for a random fault", async () => {
    const { engine, spec } = setup(() => 0.99);
    engine.arm(spec("random"));
    await engine.tick();
    const v = engine.views()[0];
    expect(v.phase).toBe("active");
    expect(v.scenario).not.toBe("random");
    expect(v.target).toBeTruthy();
  });

  it("lets a leak run until the tank is empty", async () => {
    const { game, engine, spec } = setup();
    engine.arm(spec("fuel-leak", { part: "tank", rate: 3 }));
    await engine.tick();
    expect(game.applied).toContainEqual({ op: "drain", part: "vT", resource: "LiquidFuel,Oxidizer", active: true, rate: 3 });
    for (const r of game.list.find((p) => p.id === "tank")!.resources) r.amount = 0;
    await engine.tick();
    expect(engine.views()[0].phase).toBe("cleared");
    expect(game.applied.at(-1)).toMatchObject({ op: "drain", active: false });
  });

  it("times the team's first report and first related action", async () => {
    const { engine, spec, advance } = setup();
    engine.arm(spec("dead-bank", { part: "bA" }));
    await engine.tick();
    advance(45_000);
    engine.noteAction("Relay Sat", "comms", undefined); // unrelated board
    expect(engine.views()[0].firstActionAt).toBeUndefined();
    engine.noteReport();
    advance(15_000);
    engine.noteAction("Relay Sat", "power", "battery-A");
    const v = engine.views()[0];
    expect(v.firstReportAt! - v.startedAt!).toBe(45_000);
    expect(v.firstActionAt! - v.startedAt!).toBe(60_000);
  });

  it("browns out reaction wheels on low charge when the cascade is on", async () => {
    const { game, engine, spec } = setup();
    engine.setCascade(true);
    engine.arm(spec("dead-bank", { part: "bA" }));
    await engine.tick();
    game.tel.ec = 50; // 5%
    await engine.tick();
    expect(game.list.find((p) => p.id === "core")!.wheel!.active).toBe(false);
    game.tel.ec = 400;
    await engine.tick();
    expect(game.list.find((p) => p.id === "core")!.wheel!.active).toBe(true);
  });

  it("marks a fault failed (not the engine) when its part is gone", async () => {
    const { engine, spec } = setup();
    engine.arm(spec("battery-short", { part: "nope" }));
    await engine.tick();
    expect(engine.views()[0].phase).toBe("failed");
    expect(engine.views()[0].note).toMatch(/gone/);
  });

  it("waits while the craft is unloaded (out of physics range) instead of failing, then runs", async () => {
    const { game, engine, spec } = setup();
    game.loaded = false;
    engine.arm(spec("battery-short", { part: "bB" }));
    await engine.tick();
    expect(engine.views()[0]).toMatchObject({ phase: "armed", note: UNLOADED });
    game.loaded = true;
    await engine.tick();
    expect(engine.views()[0].phase).toBe("active");
    expect(engine.views()[0].note).toBeUndefined();
    // the craft goes out of range mid-fault: paused, not failed
    game.loaded = false;
    await engine.tick();
    expect(engine.views()[0]).toMatchObject({ phase: "active", note: UNLOADED });
  });
});
