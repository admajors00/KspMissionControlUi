import { afterEach, describe, expect, it } from "vitest";
import { gatewayUrl, usesGateway, type PageLocation } from "./gateway";
import { connectAt } from "../../../shared/krpc/session";

const tunnel: PageLocation = { protocol: "https:", hostname: "missioncontrol.example.com", host: "missioncontrol.example.com", pathname: "/" };
const lan: PageLocation = { protocol: "http:", hostname: "192.168.1.20", host: "192.168.1.20:5173", pathname: "/" };

describe("usesGateway", () => {
  it("routes the page's own host through the gateway on an HTTPS page", () => {
    expect(usesGateway("missioncontrol.example.com", tunnel)).toBe(true);
    expect(usesGateway("MissionControl.example.com:8085", tunnel)).toBe(true);
    expect(usesGateway("https://missioncontrol.example.com/x", tunnel)).toBe(true);
  });
  it("leaves other hosts alone", () => {
    expect(usesGateway("192.168.1.20:8085", tunnel)).toBe(false);
    expect(usesGateway("", tunnel)).toBe(false);
  });
  it("is off for plain http pages, pages served by Telemachus, and outside a browser", () => {
    expect(usesGateway("192.168.1.20:8085", lan)).toBe(false);
    expect(usesGateway("missioncontrol.example.com", { ...tunnel, pathname: "/telemachus/mission-control/" })).toBe(false);
    expect(usesGateway("missioncontrol.example.com", null)).toBe(false);
  });
  it("builds service URLs on the page origin", () => {
    expect(gatewayUrl("krpc", "wss", tunnel)).toBe("wss://missioncontrol.example.com/__game/krpc");
    expect(gatewayUrl("jrti", "https", tunnel)).toBe("https://missioncontrol.example.com/__game/jrti");
  });
});

describe("connectAt", () => {
  const Native = globalThis.WebSocket;
  afterEach(() => {
    globalThis.WebSocket = Native;
  });

  it("opens the kRPC library's socket at the given URL and restores WebSocket", async () => {
    const opened: string[] = [];
    globalThis.WebSocket = class {
      constructor(url: string | URL) {
        opened.push(String(url));
        throw new Error("test: no network");
      }
    } as unknown as typeof WebSocket;
    const Fake = globalThis.WebSocket;
    await expect(connectAt("wss://missioncontrol.example.com/__game/krpc/", "t")).rejects.toThrow();
    expect(opened).toEqual(["wss://missioncontrol.example.com/__game/krpc/"]);
    expect(globalThis.WebSocket).toBe(Fake);
  });
});
