/**
 * The ops hub end to end: a real HTTP server with the hub on /__ops, WebSocket clients for SIMSUP and EECOM,
 * and the fault engine talking to the mock kRPC server through the real @krpc-org/krpc client.
 */
import http from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import type { WebSocketServer } from "ws";
import { startKrpcMock } from "../../mock/krpc";
import { createMockWorld } from "../../mock/krpcWorld";
import type { ClientMsg, MissionEvent, PublicState, ServerMsg, SimSupState } from "../../shared/ops/protocol";
import type { PartInfo } from "../../shared/parts/types";
import { OpsHub } from "./hub";

const KRPC_PORT = 50102;
const state: Record<string, any> = { ut: 5000, x: 0, y: 600075, vx: 174.9, vy: 0, heading: 90, pitch: 90, roll: 90, throttle: 0, stage: 2, sasMode: "StabilityAssist", paused: false, warpIndex: 0 }; // eslint-disable-line @typescript-eslint/no-explicit-any
const world = createMockWorld({ read: (k) => ({ "v.situationString": "PRELAUNCH", "r.resourceNameList": [] })[k] ?? 0, act: () => 0, state });
let krpc: WebSocketServer;
let server: http.Server;
let hub: OpsHub;
let port = 0;
let timer: ReturnType<typeof setInterval>;
const savedRoles: unknown[] = [];

class Client {
  ws: WebSocket;
  pub: PublicState | null = null;
  sim: SimSupState | null = null;
  parts: { craftId: string; parts: PartInfo[]; candidates: Record<string, string[]> } | null = null;
  errors: string[] = [];
  local: boolean | null = null;
  events: MissionEvent[] = [];
  /** Every log message received, to check that changes don't resend the whole log. */
  logMsgs: { reset: boolean; count: number }[] = [];
  ready: Promise<void>;
  constructor() {
    this.ws = new WebSocket(`ws://localhost:${port}/__ops`);
    this.ready = new Promise((res) => this.ws.once("open", () => res()));
    this.ws.on("message", (d) => {
      const m = JSON.parse(String(d)) as ServerMsg;
      if (m.t === "state") this.pub = m.state;
      if (m.t === "simsup") this.sim = m.state;
      if (m.t === "sim.parts") this.parts = m;
      if (m.t === "error") this.errors.push(m.text);
      if (m.t === "hello") this.local = m.local;
      if (m.t === "events") {
        this.events = m.reset ? m.events : [...this.events, ...m.events];
        this.logMsgs.push({ reset: m.reset, count: m.events.length });
      }
    });
  }
  send(m: ClientMsg) {
    this.ws.send(JSON.stringify(m));
  }
}

const until = async (cond: () => boolean, ms = 6000) => {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 30));
  }
};

beforeAll(async () => {
  krpc = startKrpcMock(world, KRPC_PORT);
  await new Promise((r) => krpc.once("listening", r));
  timer = setInterval(() => {
    state.ut += 0.1;
    world.tick(0.1);
  }, 100);
  server = http.createServer();
  hub = new OpsHub(undefined, undefined, { saveRoles: (r) => savedRoles.push(r) });
  hub.attach(server);
  await new Promise<void>((r) => server.listen(0, r));
  port = (server.address() as { port: number }).port;
});
afterAll(() => {
  clearInterval(timer);
  hub.dispose();
  server.close();
  krpc.close();
});

describe("mission ops hub", () => {
  const flight = () => new Client();
  let sim: Client;
  let eecom: Client;
  let fd: Client;

  it("shares the roster and runs a Go/No-Go poll", async () => {
    fd = flight();
    eecom = new Client();
    sim = new Client();
    await Promise.all([fd.ready, eecom.ready, sim.ready]);
    fd.send({ t: "join", name: "Kim", role: "FLIGHT" });
    eecom.send({ t: "join", name: "Gene", role: "EECOM" });
    sim.send({ t: "join", name: "Sly", role: "SIMSUP" });
    await until(() => (eecom.pub?.roster.length ?? 0) === 3);
    eecom.send({ t: "poll.open", question: "nope" });
    await until(() => eecom.errors.length > 0);
    fd.send({ t: "poll.open", question: "GO for launch?" });
    await until(() => !!eecom.pub?.poll);
    eecom.send({ t: "poll.answer", pollId: eecom.pub!.poll!.id, answer: "GO" });
    await until(() => fd.pub?.poll?.answers.EECOM?.answer === "GO");
    expect(eecom.sim).toBeNull(); // fault details are SimSup's only
  });

  it("connects the fault engine and lists craft and fault targets", async () => {
    sim.send({ t: "sim.connect", address: "localhost", port: KRPC_PORT });
    await until(() => sim.pub?.engine.state === "ready" && (sim.sim?.craft.length ?? 0) > 0);
    const relay = sim.sim!.craft.find((c) => c.name === "Relay Sat 1")!;
    sim.send({ t: "sim.parts", craftId: relay.id });
    await until(() => !!sim.parts);
    const shortable = sim.parts!.candidates["battery-short"].map((id) => sim.parts!.parts.find((p) => p.id === id)!.tag);
    expect(shortable).toEqual(["battery-B"]); // only the bank with a drain valve
  });

  it("runs a battery short on the mock craft, hidden from the team, until EECOM isolates the bank", async () => {
    const relay = sim.sim!.craft.find((c) => c.name === "Relay Sat 1")!;
    const bankB = sim.parts!.parts.find((p) => p.tag === "battery-B")!;
    const before = world.crafts[2].partsSim!.parts[2].resources[0].amount;
    sim.send({ t: "sim.arm", spec: { scenario: "battery-short", craftId: relay.id, craftName: relay.name, params: { part: bankB.id, rate: 10 }, trigger: { kind: "now" } } });
    await until(() => sim.sim?.faults[0]?.phase === "active");
    await until(() => world.crafts[2].partsSim!.parts[2].resources[0].amount < before - 5);
    expect(fd.events.some((e) => /short/i.test(e.text))).toBe(false);
    expect(sim.events.some((e) => /short/i.test(e.text))).toBe(true); // SimSup sees it
    // EECOM notices and reports, then isolates battery-B (in the game, as the switchboard would)
    eecom.send({ t: "report", text: "EC dropping fast", craft: "Relay Sat 1" });
    world.crafts[2].partsSim!.parts[2].resources[0].enabled = false;
    eecom.send({ t: "action", text: "ElectricCharge FLOW OFF · battery-B", craft: "Relay Sat 1", part: "battery-B", system: "power" });
    await until(() => sim.sim?.faults[0]?.phase === "isolated");
    const f = sim.sim!.faults[0];
    expect(f.firstReportAt).toBeTruthy();
    expect(f.firstActionAt).toBeTruthy();
    const level = world.crafts[2].partsSim!.parts[2].resources[0].amount;
    await new Promise((r) => setTimeout(r, 1500));
    expect(world.crafts[2].partsSim!.parts[2].resources[0].amount).toBeCloseTo(level, 1); // valve closed
    sim.send({ t: "sim.publish", on: true });
    await until(() => fd.events.some((e) => /STARTED Battery short/.test(e.text)));
  });

  it("takes role edits from the game PC: applied for everyone, saved, permissions follow", async () => {
    const pc = new Client();
    const other = new Client();
    await Promise.all([pc.ready, other.ready]);
    await until(() => pc.local !== null && !!other.pub);
    expect(pc.local).toBe(true); // the test connects over loopback, like a browser on the game PC
    other.send({ t: "join", name: "Kim", role: "EECOM" });
    await until(() => !!other.pub?.roster.some((m) => m.name === "Kim"));
    const roles = other.pub!.roles.map((r) => (r.id === "EECOM" ? { ...r, name: "POWER", perms: { ...r.perms, boards: [] } } : r));
    pc.send({ t: "roles.set", roles });
    await until(() => other.pub!.roles.find((r) => r.id === "EECOM")?.name === "POWER");
    expect(savedRoles).toHaveLength(1);
    await until(() => other.events.some((e) => /Roles and permissions updated/.test(e.text)));
    // the whole log came once, on joining; after that only what was new
    expect(other.logMsgs[0].reset).toBe(true);
    expect(other.logMsgs.slice(1).every((m) => !m.reset && m.count <= 2)).toBe(true);
    pc.ws.close();
    other.ws.close();
  });
});

describe("game PC detection", () => {
  it("counts loopback and this machine's own addresses as local", async () => {
    const { isLocalAddress } = await import("../config/file");
    const { networkInterfaces } = await import("node:os");
    expect(isLocalAddress("127.0.0.1")).toBe(true);
    expect(isLocalAddress("::ffff:127.0.0.1")).toBe(true);
    expect(isLocalAddress("::1")).toBe(true);
    const own = Object.values(networkInterfaces()).flat().find((i) => i && !i.internal)?.address;
    if (own) expect(isLocalAddress(own)).toBe(true);
    expect(isLocalAddress("100.64.12.34")).toBe(false);
    expect(isLocalAddress(undefined)).toBe(false);
  });

  it("never counts a request forwarded by a tunnel or proxy as local", async () => {
    const { isLocalRequest } = await import("../config/file");
    const at = (headers: Record<string, string>) => ({ socket: { remoteAddress: "127.0.0.1" }, headers });
    expect(isLocalRequest(at({}))).toBe(true);
    expect(isLocalRequest(at({ "cf-connecting-ip": "203.0.113.7" }))).toBe(false);
    expect(isLocalRequest(at({ "x-forwarded-for": "203.0.113.7" }))).toBe(false);
  });
});
