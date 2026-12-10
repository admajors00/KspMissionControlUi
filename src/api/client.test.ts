import { describe, expect, it } from "vitest";
import { SocketLike, TelemachusClient } from "./TelemachusClient";
import { action, parsePush } from "./protocol";

class FakeSocket implements SocketLike {
  readyState = 0;
  onopen: ((ev: unknown) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  sent: Record<string, unknown>[] = [];
  send(d: string) {
    this.sent.push(JSON.parse(d));
  }
  close() {
    this.readyState = 3;
    this.onclose?.({});
  }
  open() {
    this.readyState = 1;
    this.onopen?.({});
  }
  push(obj: unknown) {
    this.onmessage?.({ data: typeof obj === "string" ? obj : JSON.stringify(obj) });
  }
}

function setup() {
  const sockets: FakeSocket[] = [];
  const timers: { fn: () => void; ms: number; id: number }[] = [];
  let id = 0;
  const c = new TelemachusClient({
    url: "ws://x/datalink",
    rate: 250,
    socketFactory: () => {
      const s = new FakeSocket();
      sockets.push(s);
      return s;
    },
    schedule: (fn, ms) => {
      const t = { fn, ms, id: ++id };
      timers.push(t);
      return t.id;
    },
    cancel: (h) => {
      const i = timers.findIndex((t) => t.id === h);
      if (i >= 0) timers.splice(i, 1);
    },
  });
  const runTimers = () => timers.splice(0).forEach((t) => t.fn());
  return { c, sockets, timers, runTimers };
}

const tick = () => new Promise((r) => queueMicrotask(() => r(undefined)));

describe("protocol", () => {
  it("normalizes NaN/Infinity strings and bare nan tokens", () => {
    const p = parsePush('{"a":"NaN","b":"Infinity","c":"-Infinity","d":nan,"e":[1,nan]}');
    expect(Number.isNaN(p.a as number)).toBe(true);
    expect(p.b).toBe(Infinity);
    expect(p.c).toBe(-Infinity);
    expect(Number.isNaN(p.d as number)).toBe(true);
  });
  it("builds action strings and rejects commas", () => {
    expect(action("f.stage")).toBe("f.stage");
    expect(action("f.setThrottle", 0.5)).toBe("f.setThrottle[0.5]");
    expect(action("v.setAttitude", 1, 0, -1)).toBe("v.setAttitude[1,0,-1]");
    expect(() => action("x", "a,b")).toThrow();
  });
});

describe("TelemachusClient", () => {
  it("sends rate and all subscriptions on open", async () => {
    const { c, sockets } = setup();
    c.subscribe(["v.altitude", "o.ApA"]);
    c.connect();
    await tick();
    sockets[0].open();
    expect(sockets[0].sent[0]).toEqual({ rate: 250, "+": ["v.altitude", "o.ApA"] });
  });

  it("ref-counts and batches subscription diffs", async () => {
    const { c, sockets } = setup();
    c.connect();
    sockets[0].open();
    const u1 = c.subscribe(["a", "b"]);
    const u2 = c.subscribe(["b", "c"]);
    await tick();
    expect(sockets[0].sent[1]).toEqual({ "+": ["a", "b", "c"] });
    u2();
    await tick();
    expect(sockets[0].sent[2]).toEqual({ "-": ["c"] }); // b still held by u1
    u1();
    u1(); // idempotent
    await tick();
    expect(sockets[0].sent[3]).toEqual({ "-": ["a", "b"] });
    // subscribe + unsubscribe in the same tick sends nothing
    c.subscribe(["z"])();
    await tick();
    expect(sockets[0].sent.length).toBe(4);
  });

  it("resolves run() from the next push carrying the command", async () => {
    const { c, sockets } = setup();
    c.connect();
    sockets[0].open();
    const p = c.run("f.stage");
    expect(sockets[0].sent.at(-1)).toEqual({ run: ["f.stage"] });
    sockets[0].push({ "v.altitude": 5 });
    sockets[0].push({ "f.stage": 0, "v.altitude": 6 });
    expect(await p).toEqual({ command: "f.stage", value: 0, error: undefined });
  });

  it("answers duplicate commands FIFO, one per push", async () => {
    const { c, sockets } = setup();
    c.connect();
    sockets[0].open();
    const a = c.run("f.sas[true]");
    const b = c.run("f.sas[true]");
    let bDone = false;
    void b.then(() => (bDone = true));
    sockets[0].push({ "f.sas[true]": 0 });
    await a;
    await tick();
    expect(bDone).toBe(false);
    sockets[0].push({ "f.sas[true]": 2 });
    expect((await b).value).toBe(2);
  });

  it("reports unknown commands and server errors", async () => {
    const { c, sockets } = setup();
    c.connect();
    sockets[0].open();
    const a = c.run("bogus");
    const b = c.run("o.removeManeuverNode[9]");
    sockets[0].push({ unknown: ["bogus"], errors: { "o.removeManeuverNode[9]": "ArgumentOutOfRange" } });
    expect((await a).error).toBe("UNKNOWN COMMAND");
    expect((await b).error).toBe("ArgumentOutOfRange");
  });

  it("times out and fails fast when the link is down", async () => {
    const { c, sockets, runTimers } = setup();
    expect((await c.run("f.stage")).error).toBe("LINK DOWN");
    c.connect();
    sockets[0].open();
    const p = c.run("f.stage");
    runTimers();
    expect((await p).error).toBe("TIMEOUT");
  });

  it("reconnects with backoff and resubscribes", async () => {
    const { c, sockets, timers, runTimers } = setup();
    const states: string[] = [];
    c.onState((s) => states.push(s));
    c.subscribe(["v.altitude"]);
    c.connect();
    sockets[0].open();
    const pending = c.run("f.stage");
    sockets[0].close();
    expect((await pending).error).toBe("LINK DOWN");
    expect(timers[0].ms).toBe(500);
    runTimers();
    expect(sockets.length).toBe(2);
    sockets[1].close();
    expect(timers[0].ms).toBe(1000);
    runTimers();
    sockets[2].open();
    expect(sockets[2].sent[0]).toEqual({ rate: 250, "+": ["v.altitude"] });
    expect(states).toEqual(["connecting", "open", "reconnecting", "open"]);
  });

  it("does not reconnect after disconnect()", () => {
    const { c, sockets, timers } = setup();
    c.connect();
    sockets[0].open();
    c.disconnect();
    expect(timers.length).toBe(0);
    expect(c.getState()).toBe("closed");
  });
});
