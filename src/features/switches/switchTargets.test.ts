import { describe, expect, it } from "vitest";
import type { PartInfo } from "../../../shared/parts/types";
import { COMMAND_PRESETS, commandToSend, mayOperate, partActions, partCommandFor, partState, sanitizeSwitches } from "./switchTargets";

const parts: PartInfo[] = [
  { id: "7", name: "solar", title: "OX-4L", tag: "solar-1", parentId: null, resources: [], solar: { deployable: true, deployed: false, energyFlow: 0 } },
  { id: "8", name: "bat", title: "Z-200", tag: "", label: "Z-200 #1", parentId: null, resources: [{ name: "ElectricCharge", amount: 5, max: 200, enabled: true }] },
  { id: "9", name: "eng", title: "LV-909", tag: "main", parentId: null, resources: [], engine: { active: true, gimballed: true, gimbalLocked: true, thrustLimit: 1 } },
];

describe("command switches", () => {
  it("toggles send the opposite of their lamp; pushes send their command and argument", () => {
    const sas = COMMAND_PRESETS.find((p) => p.id === "sas")!.target;
    expect(commandToSend(sas, true)).toBe("f.sas[false]");
    expect(commandToSend(sas, false)).toBe("f.sas[true]");
    expect(commandToSend(COMMAND_PRESETS.find((p) => p.id === "sas-Prograde")!.target, undefined)).toBe("f.setSASMode[Prograde]");
    expect(commandToSend({ kind: "command", command: "f.stage" }, undefined)).toBe("f.stage");
  });

  it("finds parts by tag or numbered label, reads their state and flips it", () => {
    expect(partState(parts, { kind: "part", part: "solar-1", action: "solar" })).toBe(false);
    expect(partCommandFor(parts, { kind: "part", part: "solar-1", action: "solar" })).toEqual({ op: "solar", part: "7", deployed: true });
    expect(partCommandFor(parts, { kind: "part", part: "Z-200 #1", action: "flow", resource: "ElectricCharge" })).toEqual({ op: "flow", part: "8", resource: "ElectricCharge", enabled: false });
    expect(partState(parts, { kind: "part", part: "main", action: "gimbal" })).toBe(false);
    expect(partCommandFor(parts, { kind: "part", part: "main", action: "gimbal" })).toEqual({ op: "gimbalLock", part: "9", locked: false });
    expect(partCommandFor(parts, { kind: "part", part: "gone", action: "solar" })).toBeNull();
    expect(partActions(parts[2]).map((a) => a.action)).toEqual(["engine", "gimbal"]);
  });

  it("permissions: solo play anyone; otherwise a commanding role, limited to the listed roles", () => {
    const sw = { id: "1", label: "X", style: "push" as const, roles: ["BOOSTER"], target: { kind: "command" as const, command: "f.stage" } };
    expect(mayOperate(sw, undefined, true)).toBe(true);
    expect(mayOperate(sw, "BOOSTER", true)).toBe(true);
    expect(mayOperate(sw, "FLIGHT", true)).toBe(false);
    expect(mayOperate({ ...sw, roles: [] }, "FLIGHT", true)).toBe(true);
    expect(mayOperate(sw, "BOOSTER", false)).toBe(false);
  });

  it("sanitizes saved switches", () => {
    const out = sanitizeSwitches([{ label: "A", style: "weird", target: { kind: "part", part: "p", action: "warp" } }, { label: "B", target: { command: "f.ag1", stateKey: "v.ag1Value", toggle: true } }]);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ label: "B", style: "push", target: { kind: "command", toggle: true } });
  });
});
