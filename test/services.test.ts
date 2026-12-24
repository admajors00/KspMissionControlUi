/** The services working together on a fake game: reconnects, the role gate, and letting go of the craft. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ROLES } from "../shared/ops/roles";
import type { PublicState } from "../shared/ops/protocol";
import { startApp } from "../src/app/wiring";
import { flightControl } from "../src/features/guido/FlightControl";
import { FEATURES } from "../src/features/index";
import { driveControl } from "../src/features/rover/DriveControl";
import { tripRecorder } from "../src/features/rover/TripRecorder";
import { orbitTracker } from "../src/features/fido/OrbitTracker";
import { surfaceTracker } from "../src/features/retro/SurfaceTracker";
import { terrainMaps } from "../src/features/retro/TerrainMaps";
import { FailingKrpcLink, fakeServices, openKrpc } from "./fakes";

const flush = () => new Promise<void>((r) => queueMicrotask(() => queueMicrotask(() => r())));
const asRole = (role: string): Partial<PublicState> => ({ roles: DEFAULT_ROLES, roster: [{ id: "C1", name: "Jeb", role }] as PublicState["roster"] });

let stop: (() => void) | undefined;
beforeEach(() => {
  // No relay, no default layout server, no JRTI.
  vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
});
afterEach(() => {
  stop?.();
  stop = undefined;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("GameSession", () => {
  it("moves subscriptions to the new link on reconnect, and drops released ones", () => {
    const { services, links } = fakeServices();
    const before = services.session.subscribe(["a.before"]);
    services.session.connect();
    services.session.subscribe(["a.after"]);
    expect(links[0].subscribedKeys()).toEqual(expect.arrayContaining(["a.before", "a.after"]));

    services.session.connect();
    expect(links).toHaveLength(2);
    expect(links[0].subscribedKeys()).toEqual([]);
    expect(links[1].subscribedKeys()).toEqual(expect.arrayContaining(["a.before", "a.after"]));
    before();
    expect(links[1].subscribedKeys()).not.toContain("a.before");
    services.session.disconnect();
  });

  it("remembers the host, and answers NO LINK while disconnected", async () => {
    const { services } = fakeServices({ "mc.hostPort": "10.0.0.5:8085" });
    expect(services.session.store.getState().hostPort).toBe("10.0.0.5:8085");
    services.session.setHost("10.0.0.6:8085");
    expect(services.storage.get("mc.hostPort")).toBe("10.0.0.6:8085");
    expect(await services.session.run("f.stage")).toMatchObject({ error: "NO LINK" });
  });
});

describe("role gate", () => {
  it("refuses commands, with the reason in the log", async () => {
    const { services, links } = fakeServices();
    services.session.connect();
    services.gate.set("SURGEON", false);
    expect(await services.commands.send("f.stage")).toBe(false);
    expect(links[0].commands).toEqual([]);
    services.gate.set("FLIGHT", true);
    expect(await services.commands.send("f.stage")).toBe(true);
    expect(links[0].commands).toEqual(["f.stage"]);
    services.session.disconnect();
  });

  it("hands the craft back when the role loses its command while flying", async () => {
    const { services: s, links } = fakeServices();
    stop = startApp(s, FEATURES);
    const commander = DEFAULT_ROLES.find((r) => r.perms.command)!.id;
    const watcher = DEFAULT_ROLES.find((r) => !r.perms.command)!.id;
    s.ops.store.setState({ id: "C1", pub: asRole(commander) as PublicState });
    expect(s.gate.mayCommand()).toBe(true);

    s.keyboard.arm("flight");
    flightControl(s).setSlider("pitch", 1);
    await s.keyboard.tick();
    expect(flightControl(s).store.getState().engaged).toBe(true);

    s.ops.store.setState({ pub: asRole(watcher) as PublicState });
    await flush();
    expect(s.keyboard.store.getState().armed).toBe(false);
    expect(s.gate.mayCommand()).toBe(false);
    expect(links[0].commands.at(-1)).toMatch(/fbw\[0\]/i);
    s.keyboard.arm("flight");
    expect(s.keyboard.store.getState().armed).toBe(false);
  });
});

describe("keyboard control", () => {
  /** A window stand-in to press keys on. */
  const keyboard = () => {
    const target = new EventTarget();
    const key = (type: "keydown" | "keyup", k: string) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { key: k }));
    return { target: target as unknown as Window, down: (k: string) => key("keydown", k), up: (k: string) => key("keyup", k), blur: () => target.dispatchEvent(new Event("blur")) };
  };

  it("gives the keys to one scheme at a time, and lets go on Escape", () => {
    vi.useFakeTimers();
    const { services: s } = fakeServices();
    s.keyboard.register(flightControl(s));
    s.keyboard.register(driveControl(s));
    const k = keyboard();
    openKrpc(s);
    s.keyboard.arm("drive");
    const detach = s.keyboard.attach(k.target);
    k.down("w");
    k.down("q"); // not a driving key
    expect(s.keyboard.store.getState().held).toEqual(["w"]);
    k.up("w");
    expect(s.keyboard.store.getState().held).toEqual([]);
    k.down("w");
    k.blur();
    expect(s.keyboard.store.getState().held).toEqual([]);
    s.keyboard.arm("flight");
    k.down("q");
    expect(s.keyboard.store.getState()).toMatchObject({ scheme: "flight", held: ["q"] });
    k.down("Escape");
    expect(s.keyboard.store.getState().armed).toBe(false);
    detach();
  });

  it("won't arm a scheme that can't run, and says why", () => {
    const { services: s } = fakeServices();
    s.keyboard.register(flightControl(s));
    s.keyboard.register(driveControl(s));
    s.keyboard.arm("drive");
    expect(s.keyboard.store.getState().armed).toBe(false);
    expect(s.log.store.getState().entries.at(-1)?.text).toContain("DRIVING NEEDS THE KRPC LINK");
    s.keyboard.arm("flight");
    expect(s.keyboard.store.getState().armed).toBe(true);
  });

  it("holds the brake while B is down and cancels cruise", async () => {
    const { services: s, links } = fakeServices();
    s.session.connect();
    const drive = driveControl(s);
    drive.setCruise(true, 10);
    drive.keyDown("b");
    expect(drive.store.getState()).toMatchObject({ brakeHeld: true, cruise: { on: false } });
    drive.keyUp("b");
    await flush();
    expect(links[0].commands).toEqual(["f.brake[true]", "f.brake[false]"].map((c) => expect.stringMatching(new RegExp(`^${c.replace(/[.[\]]/g, "\\$&")}$`, "i"))));
    s.session.disconnect();
  });
});

describe("TripRecorder", () => {
  it("counts only on the ground, and starts a new trail after a jump", () => {
    const { services: s, links } = fakeServices();
    s.session.connect();
    const trip = tripRecorder(s);
    const end = trip.start(); // subscribes; the samples are taken by hand here
    const at = (situation: string, lat: number) =>
      links[0].push({ "v.situationString": situation, "v.surfaceSpeed": 10, "v.lat": lat, "v.long": 0, "v.body": "Kerbin" });
    at("FLYING", 0);
    trip.sample(1);
    expect(trip.store.getState()).toMatchObject({ trip: 0, track: [] });
    at("LANDED", 0);
    trip.sample(1);
    at("LANDED", 0.001); // about 10 m
    trip.sample(1);
    expect(trip.store.getState().trip).toBeCloseTo(20);
    expect(trip.store.getState().track).toHaveLength(2);
    at("LANDED", 5);
    trip.sample(1);
    expect(trip.store.getState().track).toEqual([[5, 0]]);
    end();
    s.session.disconnect();
  });
});

describe("LayoutStore", () => {
  it("follows the default until the first edit, saves the copy, and undoes back", () => {
    const { services: s } = fakeServices();
    const base = s.layout.tabs();
    s.layout.edit((tabs) => tabs.slice(1));
    expect(s.layout.tabs()).toHaveLength(base.length - 1);
    expect(s.storage.get("mc.ui.v2")).not.toBeNull();
    s.layout.undo();
    expect(s.layout.tabs()).toBe(base);
    s.layout.redo();
    expect(s.layout.tabs()).toHaveLength(base.length - 1);
    s.layout.followDefault();
    expect(s.layout.store.getState().mine).toBeNull();
  });
});

describe("a kRPC that fails every call", () => {
  it("leaves the trackers empty and the rest of the app working", async () => {
    const krpcLinks: FailingKrpcLink[] = [];
    const krpc = { id: "krpc", create: () => (krpcLinks.push(new FailingKrpcLink()), krpcLinks.at(-1)!) };
    const { services: s, links } = fakeServices({}, [krpc]);
    s.session.connect();
    for (const l of krpcLinks) l.connect();
    const orbits = orbitTracker(s);
    const surface = surfaceTracker(s);
    const terrain = terrainMaps(s);
    const stops = [s.parts.watch(), orbits.watch(["1"]), surface.watch(["1"])];
    terrain.want("Kerbin", 600000);
    await Promise.all([orbits.read(), surface.read()]);
    await new Promise((r) => setTimeout(r, 0));
    expect(krpcLinks[0].calls).toEqual(expect.arrayContaining(["listCraft", "listBodies", "waypoints", "launchSites", "readParts", "hasOcean"]));
    expect(surface.store.getState()).toMatchObject({ craft: [], waypoints: [], sites: null });
    expect(s.parts.store.getState().parts).toEqual([]);
    expect(await s.parts.command({ kind: "toggle", part: "p1" } as never)).toMatch(/FAILED/);
    // Telemachus still takes commands
    await s.commands.send("f.stage");
    expect(links[0].commands).toContain("f.stage");
    for (const stop of stops) stop();
    s.session.disconnect();
  });
});

describe("saved per-copy settings", () => {
  it("forgets those of panels no longer in this browser's own layout, at start", () => {
    const { services: s } = fakeServices({ "mc.map.GONE": "{}", "mc.cam.GONE:m1": "{}", "mc.map.MINE": "{}", "mc.sb.layout.power.Ship": "{}" });
    expect(s.storage.keys()).toContain("mc.map.GONE");
    // following the default: nothing is pruned (the dev server may yet send a default with more panels)
    stop = startApp(s, FEATURES);
    stop();
    expect(s.storage.get("mc.map.GONE")).not.toBeNull();
    s.layout.edit((tabs) => [{ ...tabs[0], items: [...tabs[0].items, { kind: "panel", id: "MINE", type: "orbit-map", span: 6 }] }, ...tabs.slice(1)]);
    stop = startApp(s, FEATURES);
    expect(s.storage.get("mc.map.GONE")).toBeNull();
    expect(s.storage.get("mc.cam.GONE:m1")).toBeNull();
    expect(s.storage.get("mc.map.MINE")).not.toBeNull();
    expect(s.storage.get("mc.sb.layout.power.Ship")).not.toBeNull(); // per craft, not per copy
  });
});
