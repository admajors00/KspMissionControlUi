import { describe, expect, it } from "vitest";
import { NEW_TRIGGER, toTrigger } from "./trigger";

describe("toTrigger", () => {
  it("turns the typed fields into a trigger", () => {
    expect(toTrigger(NEW_TRIGGER)).toEqual({ kind: "now" });
    expect(toTrigger({ ...NEW_TRIGGER, kind: "met", met: "90" })).toEqual({ kind: "met", met: 90 });
    expect(toTrigger({ ...NEW_TRIGGER, kind: "random", from: "5", to: "x" })).toEqual({ kind: "random", from: 5, to: 0 });
    expect(toTrigger({ ...NEW_TRIGGER, kind: "event", event: "altitudeBelow", arg: "70000" })).toEqual({ kind: "event", event: { type: "altitudeBelow", meters: 70000 } });
    expect(toTrigger({ ...NEW_TRIGGER, kind: "event", event: "soi", arg: " " })).toEqual({ kind: "event", event: { type: "soi", body: "Mun" } });
  });
});
