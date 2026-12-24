/**
 * End to end through the real @krpc-org/krpc client: KrpcLink ⇄ protobuf over WebSockets ⇄ the mock kRPC
 * server (mock/krpc.ts) serving three craft.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { WebSocketServer } from "ws";
import { startKrpcMock } from "../../../../mock/krpc";
import { createMockWorld } from "../../../../mock/krpcWorld";
import { MOCK_WAYPOINTS, mockBiome, mockTerrain } from "../../../../mock/terrain";
import { KrpcLink } from "./KrpcLink";
import { openKrpcSession } from "../../../../shared/krpc/session";

const PORT = 50101;
const state: Record<string, any> = { ut: 5000, x: 0, y: 600075, vx: 174.9, vy: 0, heading: 90, pitch: 90, roll: 90, throttle: 0, stage: 2, sas: false, sasMode: "StabilityAssist", paused: false, warpIndex: 0 }; // eslint-disable-line @typescript-eslint/no-explicit-any
const reads: Record<string, unknown> = { "v.situationString": "PRELAUNCH", "v.altitude": 75, "v.mass": 20, "r.resourceNameList": [] };
const world = createMockWorld({ read: (k) => reads[k] ?? 0, act: (k) => (k === "f.stage" ? state.stage-- : 0), state });
let server: WebSocketServer;
let link: KrpcLink;
const values: Record<string, unknown> = {};
const until = async (cond: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 25));
  }
};
let timer: ReturnType<typeof setInterval>;

beforeAll(async () => {
  server = startKrpcMock(world, PORT);
  await new Promise((r) => server.once("listening", r));
  timer = setInterval(() => {
    state.ut += 0.05;
    world.tick(0.05);
  }, 50);
  link = new KrpcLink({ open: () => openKrpcSession({ address: "localhost", port: PORT, clientName: "test" }), selection: { load: () => null, save: () => {} } });
  link.onValues((v) => Object.assign(values, v));
  link.connect();
  link.subscribe(["v.name", "n.pitch", "n.heading", "v.situationString", "f.sasMode", "v.altitude", "t.universalTime", "v.surfaceSpeed", "v.wheelThrottle"]);
  await until(() => link.getState() === "open");
});
afterAll(() => {
  clearInterval(timer);
  link.disconnect();
  server.close();
});

describe("kRPC integration", () => {
  it("follows the active craft by default, with values converted to Telemachus conventions", async () => {
    await until(() => values["v.name"] === "Ground Test Vehicle");
    expect(link.followsActive()).toBe(true);
    expect(values["v.situationString"]).toBe("Pre-Launch");
  });

  it("streams values as they change", async () => {
    await until(() => typeof values["t.universalTime"] === "number");
    const first = values["t.universalTime"] as number;
    await until(() => (values["t.universalTime"] as number) > first);
  });

  it("lists the flyable craft, active first", async () => {
    const list = await link.listCraft();
    expect(list.map((c) => c.name)).toEqual(["Ground Test Vehicle", "Kerbal X-2", "Relay Sat 1", "Rover R-1"]);
    expect(list[0].isActive).toBe(true);
    expect(list[2].packed).toBe(true); // in orbit, far beyond physics range
  });

  it("flies a craft that isn't KSP's active one", async () => {
    const x2 = (await link.listCraft()).find((c) => c.name === "Kerbal X-2")!;
    link.select(x2.id);
    await until(() => values["v.name"] === "Kerbal X-2");
    expect(link.followsActive()).toBe(false);
    expect((await link.run("v.setPitchYawRollXYZ[-1,0,0,0,0,0]")).error).toBeUndefined();
    await until(() => (values["n.pitch"] as number) < 85);
    await link.run("v.setPitchYawRollXYZ[0,0,0,0,0,0]");
    expect((await link.run("f.setSASMode[Prograde]")).error).toBeUndefined();
    await until(() => values["f.sasMode"] === "Prograde");
  });

  it("drives a rover like a car with wheel throttle and steering", async () => {
    const rover = (await link.listCraft()).find((c) => c.name === "Rover R-1")!;
    link.select(rover.id);
    await until(() => values["v.name"] === "Rover R-1");
    expect(values["v.situationString"]).toBe("Landed");
    expect((await link.run("f.brake[False]")).error).toBeUndefined();
    expect((await link.run("v.setWheelThrottleSteer[1,0]")).error).toBeUndefined();
    await until(() => (values["v.surfaceSpeed"] as number) > 2);
    expect(values["v.wheelThrottle"]).toBe(1);
    const hdg = values["n.heading"] as number;
    await link.run("v.setWheelSteer[1]"); // +1 = left: heading decreases
    await until(() => ((values["n.heading"] as number) - hdg + 540) % 360 - 180 < -5);
    await link.run("v.setWheelThrottleSteer[0,0]");
    await link.run("f.brake[True]");
    await until(() => (values["v.surfaceSpeed"] as number) < 0.1, 5000);
  });

  it("refuses staging a non-active craft, then allows it once made active", async () => {
    const x2 = (await link.listCraft()).find((c) => c.name === "Kerbal X-2")!;
    link.select(x2.id);
    await until(() => values["v.name"] === "Kerbal X-2");
    expect((await link.run("f.stage")).error).toMatch(/ACTIVE/);
    await link.makeActive(x2.id);
    await until(() => link.followsActive());
    expect((await link.run("f.stage")).error).toBeUndefined();
  });

  it("lists targets (other craft, then bodies) and sets one of each", async () => {
    const targets = await link.listTargets();
    const vessels = targets.filter((t) => t.kind === "vessel").map((t) => t.name);
    const active = (await link.listCraft()).find((c) => c.isActive)!.name;
    expect(vessels).toContain("Relay Sat 1");
    expect(vessels).not.toContain(active); // the active craft can't target itself
    const detail = (name: string) => targets.find((t) => t.name === name)!.detail;
    expect(detail("Relay Sat 1")).toMatch(/Kerbin · Orbiting$/);
    expect(targets.filter((t) => t.kind === "vessel").some((t) => /· (Landed|Pre-Launch)$/.test(t.detail))).toBe(true);
    expect(targets.filter((t) => t.kind === "body").map((t) => t.name)).toEqual(expect.arrayContaining(["Mun", "Minmus", "Sun"]));

    await link.setTarget(targets.find((t) => t.name === "Mun")!.id);
    expect(world.target).toEqual({ kind: "body", name: "Mun" });
    await link.setTarget(targets.find((t) => t.name === "Relay Sat 1")!.id);
    expect(world.target).toMatchObject({ kind: "vessel", name: "Relay Sat 1" });
    await expect(link.setTarget("body:Nowhere")).rejects.toThrow();
  });

  it("streams where the target is and the next burn, following each change", async () => {
    link.select(null);
    await until(() => link.followsActive());
    const off = link.subscribe(["tar.offset", "o.nextNodeBurn"]);
    const offset = () => values["tar.offset"] as number[] | null;
    try {
      const targets = await link.listTargets();
      const pick = (name: string) => link.setTarget(targets.find((t) => t.name === name)!.id);
      await pick("Mun");
      await until(() => !!offset() && Math.hypot(...offset()!) > 1e7);
      expect(Math.hypot(...offset()!)).toBeLessThan(13e6);
      await pick("Relay Sat 1");
      await until(() => !!offset() && Math.hypot(...offset()!) < 2e6);
      world.target = null;
      await until(() => offset() === null);

      const burn = () => values["o.nextNodeBurn"] as number[] | null | undefined;
      expect(burn() ?? null).toBeNull();
      state.nodes = [{ UT: state.ut, dv: [0, 0, 50] }];
      await until(() => !!burn());
      expect(Math.hypot(...burn()!)).toBeCloseTo(50, 3);
      state.nodes = [];
      await until(() => burn() === null);
    } finally {
      off();
    }
  });

  it("reads the orbits of bodies and of other craft, in degrees", async () => {
    const bodies = await link.orbits.listBodies();
    const body = (name: string) => bodies.find((b) => b.name === name)!;
    expect(body("Sun").orbit).toBeNull();
    expect(body("Minmus").orbit).toMatchObject({ body: "Kerbin", sma: 47000000 });
    expect(body("Minmus").orbit!.inc).toBeCloseTo(6, 6);
    expect(body("Kerbin")).toMatchObject({ radius: 600000, atmosphere: 70000 });
    expect(body("Mun").mu! / 6.5138398e10).toBeCloseTo(1, 5); // a float in kRPC

    const relay = (await link.listCraft()).find((c) => c.name === "Relay Sat 1")!;
    const orbits = await link.orbits.craftOrbits!([relay.id, "999999"]);
    expect(Object.keys(orbits)).toEqual([relay.id]);
    expect(orbits[relay.id]).toMatchObject({ body: "Kerbin" });
    expect(orbits[relay.id].inc).toBeCloseTo(51.6, 6);
    expect(360 / orbits[relay.id].motion).toBeCloseTo(1958, 0);
  });

  it("reads where craft are on the surface, the terrain and the waypoints", async () => {
    const rover = (await link.listCraft()).find((c) => c.name === "Rover R-1")!;
    const at = await link.surface.craftPositions([rover.id, "999999"]);
    expect(Object.keys(at)).toEqual([rover.id]);
    expect(at[rover.id]).toMatchObject({ body: "Kerbin" });
    expect(at[rover.id].lat).toBeCloseTo(-0.0972, 1);
    expect(at[rover.id].lon).toBeCloseTo(-74.5577, 1);

    const points = [{ lat: 0, lon: 0 }, { lat: 45, lon: 120 }];
    expect(await link.surface.terrain("Kerbin", points)).toEqual(points.map((p) => mockTerrain("Kerbin", p.lat, p.lon)));
    await expect(link.surface.terrain("Nowhere", points)).rejects.toThrow();
    expect(await link.surface.biomes("Kerbin", points)).toEqual(points.map((p) => mockBiome("Kerbin", p.lat, p.lon)));
    expect(await link.surface.hasOcean("Kerbin")).toBe(true);
    expect(await link.surface.hasOcean("Mun")).toBe(false);
    expect(await link.surface.waypoints()).toEqual(MOCK_WAYPOINTS);
    expect((await link.surface.launchSites()).map((s) => `${s.name}@${s.body}`)).toEqual(["KSC@Kerbin", "Island Airfield@Kerbin", "Woomerang@Kerbin"]);
  });
});
