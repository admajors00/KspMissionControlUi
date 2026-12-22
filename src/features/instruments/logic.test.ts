import { describe, expect, it } from "vitest";
import type { TelemetryValue } from "../../core/api/protocol";
import { modulesFromFields } from "../../core/layout/instruments";
import { allHold, anyHolds, dialReading, fieldKeys, fieldRow, fieldText, fillTemplate, gaugeMissing, gaugeReading, holds, templateKeys, toneOf } from "./logic";
import { parseFields, parseLamps, parseSlider } from "./parse";

const values: Record<string, TelemetryValue> = {
  "v.altitude": 12345,
  "v.crewCapacity": 4,
  "v.crewCount": 2,
  "v.sasValue": true,
  "v.rcsValue": false,
  "comm.controlState": "None",
  "@orbit.pe": 60000,
  "@orbit.atmo": 70000,
  "r.resource[Ore]": -1,
  "r.resource[LiquidFuel]": 90,
  "r.resourceMax[LiquidFuel]": 360,
  "f.throttle": 0.5,
};
const read = (k: string | undefined) => (k ? values[k] : undefined);

describe("templates", () => {
  it("fills in values, formatted when asked", () => {
    expect(templateKeys("/ {v.crewCapacity:num0} and {@orbit.atmo}")).toEqual(["v.crewCapacity", "@orbit.atmo"]);
    expect(fillTemplate("/ {v.crewCapacity:num0}", read)).toBe("/ 4");
    expect(fillTemplate("BELOW ATMO ({@orbit.atmo:dist})", read)).toBe("BELOW ATMO (70.00 km)");
    expect(fillTemplate("{f.throttle:pct}", read)).toBe("50%");
    expect(fillTemplate("no {braces here}", read)).toBe("no {braces here}");
  });
});

describe("fields", () => {
  it("formats with a unit that may hold another value", () => {
    expect(fieldText({ key: "v.crewCount", label: "CREW", format: "num0", unit: "/ {v.crewCapacity:num0}" }, read)).toEqual({ value: "2", unit: "/ 4" });
    expect(fieldText({ key: "v.altitude", label: "ALT", format: "dist" }, read)).toEqual({ value: "12.35", unit: "km" });
    expect(fieldRow({ key: "v.altitude", label: "ALT", format: "dist" }, read)).toEqual(["12.35 km", ""]);
  });

  it("turns red against limits given as numbers or keys, tested on the alarm key", () => {
    expect(toneOf({ key: "@orbit.pe", label: "", format: "dist", tone: "green", redBelow: "@orbit.atmo" }, read)).toBe("red");
    expect(toneOf({ key: "@orbit.pe", label: "", format: "dist", tone: "green", redBelow: 50000 }, read)).toBe("green");
    expect(toneOf({ key: "v.altitude", label: "", format: "dist", alarmKey: "f.throttle", redAbove: 0.4 }, read)).toBe("red");
  });

  it("lists every key a field reads", () => {
    expect(fieldKeys({ key: "a", key2: "b", label: "", format: "x", redBelow: "c", redAbove: 5, max: "d", unit: "/ {e}" })).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("reads gauges, with percent scaling and missing resources", () => {
    expect(gaugeReading({ key: "f.throttle", label: "", format: "pct" }, read)).toEqual({ value: 50, max: 100, unit: "%" });
    expect(gaugeReading({ key: "r.resource[LiquidFuel]", label: "", format: "num0", max: "r.resourceMax[LiquidFuel]" }, read)).toEqual({ value: 90, max: 360, unit: undefined });
    expect(gaugeMissing({ key: "r.resource[Ore]", label: "", format: "num0", max: "100" }, read)).toBe(true);
    expect(gaugeMissing({ key: "r.resource[LiquidFuel]", label: "", format: "num0" }, read)).toBe(true);
  });

  it("places a dial's needle and red band", () => {
    const d = dialReading({ key: "f.throttle", label: "", format: "num2", min: "0", max: "2", redAbove: 1.5 }, read);
    expect(d.frac).toBe(0.25);
    expect([d.redFrom, d.redTo]).toEqual([0.75, 1]);
    expect(dialReading({ key: "nothing", label: "", format: "num0" }, read).frac).toBeUndefined();
  });
});

describe("conditions", () => {
  it("tests truth, numbers, text and other keys", () => {
    expect(holds({ key: "v.sasValue", op: "true" }, read)).toBe(true);
    expect(holds({ key: "v.rcsValue", op: "false" }, read)).toBe(true);
    expect(holds({ key: "missing", op: "notFalse" }, read)).toBe(true);
    expect(holds({ key: "missing", op: "false" }, read)).toBe(false);
    expect(holds({ key: "v.altitude", op: ">", value: 10000 }, read)).toBe(true);
    expect(holds({ key: "@orbit.pe", op: "<", ref: "@orbit.atmo" }, read)).toBe(true);
    expect(holds({ key: "comm.controlState", op: "=", value: "none" }, read)).toBe(true);
    expect(holds({ key: "comm.controlState", op: "!=", value: "none" }, read)).toBe(false);
    expect(holds({ key: "missing", op: "!=", value: 1 }, read)).toBe(false);
  });

  it("combines them", () => {
    expect(allHold(undefined, read)).toBe(true);
    expect(allHold([{ key: "v.sasValue", op: "true" }, { key: "v.rcsValue", op: "true" }], read)).toBe(false);
    expect(anyHolds([{ key: "v.sasValue", op: "true" }, { key: "v.rcsValue", op: "true" }], read)).toBe(true);
    expect(anyHolds([], read)).toBe(false);
  });
});

describe("saved settings", () => {
  it("keeps what's usable", () => {
    expect(parseFields({ items: [null, { key: 3 }, { key: "v.x", label: 4, format: "", tone: "purple", redBelow: "v.y", size: "big", height: "x" }] })).toEqual({
      items: [{ key: "v.x", label: "", format: "num1", redBelow: "v.y", size: "big" }],
    });
    expect(parseLamps({ items: [{ label: "L", color: "pink", when: [{ key: "a", op: "??" }, { key: "b", op: ">", value: 2 }] }] })).toEqual({
      items: [{ label: "L", color: "amber", when: [{ key: "b", op: ">", value: 2 }] }],
    });
    expect(parseSlider({ min: 5, max: 1, step: -1 })).toMatchObject({ min: 5, max: 6, step: 0.01 });
  });

  it("turns an old data panel's fields into modules, a module per run of one kind", () => {
    const mods = modulesFromFields([
      { key: "a", label: "A", view: "big", format: "dist" },
      { key: "b", label: "B", view: "big", format: "dist" },
      { key: "c", label: "C", view: "seg", format: "num0" },
      { key: "d", label: "D", view: "seg", format: "num0", newRow: true },
      { key: "e", label: "E", view: "row", format: "text" },
      { key: "f", label: "F", view: "chart", format: "kilo", color: "#ffb000" },
      { key: "g", label: "G", view: "gauge", format: "num0", max: "100" },
    ]);
    expect(mods.map((m) => m.kind)).toEqual(["readouts", "readouts", "readouts", "list", "chart", "gauges"]);
    expect(mods[0].config).toEqual({
      items: [
        { key: "a", label: "A", format: "dist", size: "big" },
        { key: "b", label: "B", format: "dist", size: "big" },
      ],
    });
    expect(mods[4].config).toEqual({ items: [{ key: "f", label: "F", format: "kilo", color: "#ffb000" }] });
  });
});
