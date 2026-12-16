import type { PartInfo } from "../../../shared/parts/types";
import { partLabel } from "../../../shared/parts/types";
import type { Scenario, ScenarioTick } from "../types";
import { holdScenario, targetPart } from "./common";

const PROPELLANTS = ["LiquidFuel", "Oxidizer", "MonoPropellant", "XenonGas"];
const props = (p: PartInfo) => p.resources.filter((r) => PROPELLANTS.includes(r.name) && r.max > 0);
const leakValve = (parts: PartInfo[], tank: PartInfo) => {
  const names = props(tank).map((r) => r.name);
  return parts.find((v) => v.parentId === tank.id && v.drain && names.some((n) => v.drain!.resources.includes(n)));
};

/**
 * A tank leaks through its drain valve until it's empty. Flow lock doesn't stop a leak; the team saves what
 * they can by moving it to other tanks before it's gone, then replans with what's left.
 */
export const fuelLeak: Scenario = {
  info: {
    id: "fuel-leak",
    title: "Propellant leak",
    system: "propulsion",
    roles: ["BOOSTER", "FIDO"],
    summary: "A tank leaks propellant overboard until it's empty.",
    symptoms: "Propellant falls with the engines off; the leaking tank empties faster than the others.",
    fixes: "Find the tank, transfer its propellant into other tanks before it's lost; FIDO replans with the smaller budget.",
    params: [
      { key: "part", label: "TANK", kind: "part" },
      { key: "rate", label: "LEAK UNITS/s", kind: "number", default: 1, min: 0.05, max: 20 },
    ],
    requires: "An FTE-1 drain valve on the tank",
  },
  candidates: (parts) => parts.filter((p) => props(p).length > 0 && !!leakValve(parts, p)),
  target: async (ctx) => partLabel(await targetPart(ctx)),
  async start(ctx) {
    const tank = await targetPart(ctx);
    const valve = leakValve(await ctx.parts(), tank);
    if (!valve) throw new Error(`no drain valve on ${partLabel(tank)}`);
    const names = props(tank).map((r) => r.name).filter((n) => valve.drain!.resources.includes(n));
    ctx.state.valve = valve.id;
    ctx.state.resources = names.join(",");
    await ctx.apply({ op: "drain", part: valve.id, resource: names.join(","), active: true, rate: Number(ctx.params.rate ?? 1) });
    ctx.log(`LEAK in ${partLabel(tank)}: ${names.join(" + ")} at ${ctx.params.rate ?? 1}/s`);
  },
  async tick(ctx): Promise<ScenarioTick> {
    const tank = await targetPart(ctx);
    const names = String(ctx.state.resources).split(",");
    const left = tank.resources.filter((r) => names.includes(r.name)).reduce((a, r) => a + r.amount, 0);
    const max = tank.resources.filter((r) => names.includes(r.name)).reduce((a, r) => a + r.max, 0);
    if (left <= Math.max(0.01, max * 0.005)) {
      ctx.log(`${partLabel(tank)} is empty: leak has run its course`);
      return "cleared";
    }
    return "active";
  },
  async stop(ctx) {
    if (ctx.state.valve) await ctx.apply({ op: "drain", part: String(ctx.state.valve), resource: String(ctx.state.resources), active: false });
  },
};

export const stuckGimbal = holdScenario({
  info: {
    id: "stuck-gimbal",
    title: "Engine gimbal stuck",
    system: "propulsion",
    roles: ["GUIDO", "BOOSTER"],
    summary: "An engine's gimbal locks and won't steer.",
    symptoms: "The craft veers off when the engine fires; attitude holds poorly under thrust.",
    fixes: "Steer with RCS or reaction wheels, shorter burns, differential throttle with other engines.",
  },
  filter: (p) => !!p.engine?.gimballed,
  failed: (p) => p.engine?.gimbalLocked === true,
  fail: (p) => ({ op: "gimbalLock", part: p.id, locked: true }),
  undoText: "Team tried to free the gimbal on",
});

export const engineFailure = holdScenario({
  info: {
    id: "engine-failure",
    title: "Engine failure",
    system: "propulsion",
    roles: ["BOOSTER", "FIDO"],
    summary: "An engine shuts down and won't relight.",
    symptoms: "Thrust drops (or never comes) on that engine; asymmetric thrust on multi-engine stages.",
    fixes: "Use the other engines (thrust limits to balance), stage early, replan the burn.",
  },
  filter: (p) => !!p.engine,
  failed: (p) => p.engine?.active === false,
  fail: (p) => ({ op: "engine", part: p.id, active: false }),
  undoText: "Team tried to relight",
});
