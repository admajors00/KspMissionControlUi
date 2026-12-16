import { describe, expect, it } from "vitest";
import { type AutoLink, autoEnable, decide, probeWebSocket } from "./autoLinks";
import { krpcEndpoint } from "./krpc/settings";

function link(over: Partial<AutoLink> & { reachable?: boolean }): AutoLink & { calls: boolean[]; probes: number } {
  const l = {
    auto: true,
    enabled: false,
    working: false,
    calls: [] as boolean[],
    probes: 0,
    probe: async () => {
      l.probes++;
      return over.reachable ?? false;
    },
    setEnabled: (on: boolean) => void l.calls.push(on),
    ...over,
  };
  return l;
}

describe("decide", () => {
  it("follows reachability only while auto", () => {
    expect(decide(true, false, true)).toBe(true);
    expect(decide(true, true, false)).toBe(false);
    expect(decide(true, true, true)).toBeNull();
    expect(decide(false, false, true)).toBeNull();
    expect(decide(undefined, true, false)).toBeNull();
  });
});

describe("autoEnable", () => {
  it("turns on a reachable auto link and off an unreachable one", async () => {
    const up = link({ reachable: true });
    const down = link({ enabled: true, reachable: false });
    await autoEnable(() => [up, down]);
    expect(up.calls).toEqual([true]);
    expect(down.calls).toEqual([false]);
  });

  it("leaves chosen and working links alone, without probing", async () => {
    const chosen = link({ auto: false, reachable: true });
    const working = link({ enabled: true, working: true });
    await autoEnable(() => [chosen, working]);
    expect(chosen.probes + working.probes).toBe(0);
    expect(chosen.calls).toEqual([]);
    expect(working.calls).toEqual([]);
  });

  it("lets a choice made during the probe win", async () => {
    const l = link({ reachable: true });
    let first = true;
    await autoEnable(() => {
      if (first) return (first = false), [l];
      return [{ ...l, auto: false }];
    });
    expect(l.calls).toEqual([]);
  });
});

describe("probeWebSocket", () => {
  const fake = (event: "open" | "error" | null) =>
    class {
      onopen: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;
      constructor() {
        if (event) setTimeout(() => (event === "open" ? this.onopen?.() : this.onerror?.()), 0);
      }
      close() {}
    } as unknown as typeof WebSocket;

  it("is true when the socket opens, false on error or timeout", async () => {
    expect(await probeWebSocket("ws://x/", 1000, fake("open"))).toBe(true);
    expect(await probeWebSocket("ws://x/", 1000, fake("error"))).toBe(false);
    expect(await probeWebSocket("ws://x/", 10, fake(null))).toBe(false);
  });
});

describe("krpcEndpoint", () => {
  it("defaults the host to Telemachus's and brackets IPv6", () => {
    expect(krpcEndpoint("192.168.1.20:8085", { enabled: false, address: "", port: 50001 }).url).toBe("ws://192.168.1.20:50001/");
    expect(krpcEndpoint("x:8085", { enabled: false, address: "::1", port: 50001 }).url).toBe("ws://[::1]:50001/");
  });
});
