import type { PartInfo } from "../../../shared/parts/types";
import { ELECTRIC_CHARGE as EC } from "../../../shared/domain/resources";
import { partLabel } from "../../../shared/parts/types";
import type { Scenario, ScenarioTick } from "../types";
import { holdScenario, targetPart, valveFor } from "./common";

const hasEC = (p: PartInfo) => p.resources.some((r) => r.name === EC && r.max > 0);
const ecOf = (p: PartInfo) => p.resources.find((r) => r.name === EC);

/**
 * Short in a battery bank: the bank's drain valve bleeds charge while the bank is on the bus. Isolating the bank
 * (flow off) stops it; isolated for 30 s counts as fixed. Needs an FTE-1 drain valve on the bank that can drain
 * electric charge (KSP decides which resources a valve can drain).
 */
export const batteryShort: Scenario = {
  info: {
    id: "battery-short",
    title: "Battery short",
    system: "power",
    roles: ["EECOM"],
    summary: "A battery bank shorts and bleeds charge while it's on the bus.",
    symptoms: "Charge falls faster than the loads explain; worse the fuller the bank.",
    fixes: "Find the bank by isolating banks one at a time, keep it isolated; shed load or replan around the lost capacity.",
    params: [
      { key: "part", label: "BANK", kind: "part" },
      { key: "rate", label: "BLEED EC/s", kind: "number", default: 1.5, min: 0.1, max: 20 },
    ],
    requires: "An FTE-1 drain valve on the bank that can drain ElectricCharge",
  },
  candidates: (parts) => parts.filter((p) => hasEC(p) && !!valveFor(parts, p, EC)),
  target: async (ctx) => partLabel(await targetPart(ctx)),
  async start(ctx) {
    const bank = await targetPart(ctx);
    const valve = valveFor(await ctx.parts(), bank, EC);
    if (!valve) throw new Error(`no drain valve on ${partLabel(bank)} that can drain ElectricCharge`);
    ctx.state.valve = valve.id;
    ctx.state.draining = false;
    ctx.log(`SHORT in ${partLabel(bank)} (${ctx.params.rate ?? 1.5} EC/s while on the bus)`);
  },
  async tick(ctx): Promise<ScenarioTick> {
    const bank = await targetPart(ctx);
    const onBus = ecOf(bank)?.enabled ?? false;
    const valve = String(ctx.state.valve);
    if (onBus && !ctx.state.draining) {
      await ctx.apply({ op: "drain", part: valve, resource: EC, active: true, rate: Number(ctx.params.rate ?? 1.5) });
      ctx.state.draining = true;
      ctx.state.isolatedSince = undefined;
      if (ctx.state.wasIsolated) ctx.log(`${partLabel(bank)} back on the bus: short bleeding again`);
    } else if (!onBus && ctx.state.draining) {
      await ctx.apply({ op: "drain", part: valve, resource: EC, active: false });
      ctx.state.draining = false;
      ctx.state.wasIsolated = true;
      ctx.state.isolatedSince = ctx.now();
      ctx.log(`${partLabel(bank)} isolated: short contained`);
    }
    if (!onBus) {
      const since = (ctx.state.isolatedSince as number | undefined) ?? ctx.now();
      return ctx.now() - since >= 30_000 ? "cleared" : "isolated";
    }
    return "active";
  },
  async stop(ctx) {
    if (ctx.state.draining && ctx.state.valve) await ctx.apply({ op: "drain", part: String(ctx.state.valve), resource: EC, active: false });
    ctx.state.draining = false;
  },
};

/** A bank dies: its flow is cut and stays cut. The craft has less storage; the team must budget for it. */
export const deadBank = holdScenario({
  info: {
    id: "dead-bank",
    title: "Dead battery bank",
    system: "power",
    roles: ["EECOM"],
    summary: "A battery bank fails open: none of its charge reaches the bus.",
    symptoms: "Less storage than expected; charge swings hard between sun and shadow; the bank's charge never moves.",
    fixes: "Shed load in shadow, run fuel cells, point panels at the sun, change the timeline. Moving charge out of the dead bank doesn't work.",
  },
  filter: hasEC,
  failed: (p) => ecOf(p)?.enabled === false,
  fail: (p) => ({ op: "flow", part: p.id, resource: EC, enabled: false }),
  undoText: "Team tried to bring back",
});

/** A solar panel jams retracted. */
export const solarJam = holdScenario({
  info: {
    id: "solar-jam",
    title: "Solar panel jammed",
    system: "power",
    roles: ["EECOM", "GUIDO"],
    summary: "A deployable solar panel jams retracted and won't extend.",
    symptoms: "Less charging than planned in sunlight; the panel's output reads zero.",
    fixes: "Orient the other panels to the sun (costs GUIDO's attitude), shed load, run fuel cells.",
  },
  filter: (p) => !!p.solar?.deployable,
  failed: (p) => p.solar?.deployed === false,
  fail: (p) => ({ op: "solar", part: p.id, deployed: false }),
  undoText: "Team tried to extend",
});

/** A fuel cell fails: its converter stops and won't restart. */
export const fuelCellFailure = holdScenario({
  info: {
    id: "fuel-cell-failure",
    title: "Fuel cell failure",
    system: "power",
    roles: ["EECOM"],
    summary: "A fuel cell (resource converter) stops and won't restart.",
    symptoms: "Charge stops rising when the fuel cell should be carrying the load; fuel use stops.",
    fixes: "Shed load, use solar or another fuel cell, replan.",
  },
  filter: (p) => !!p.converters?.length,
  failed: (p) => !p.converters?.some((c) => c.active),
  fail: (p) => ({ op: "converter", part: p.id, index: Math.max(0, p.converters?.findIndex((c) => c.active) ?? 0), active: false }),
  undoText: "Team tried to restart",
});
