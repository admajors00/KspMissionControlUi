/**
 * Parts and a simple resource-flow simulation for the mock kRPC craft, so switchboards, faults and
 * diagnosis can be exercised without KSP:
 *  - resources sit in parts; flow-locked parts are skipped when the craft draws or stores;
 *  - loads (probe core, reaction wheels, antennas, lights, motors, Kerbalism-style processes, crew) draw
 *    electric charge and life support; solar panels, fuel cells and RTGs make it;
 *  - drain valves empty their parent part (that's how faults cause real leaks and shorts);
 *  - transfers move a resource between two parts;
 *  - with no charge left, wheels and antennas stop working (craft.powered()).
 */

export interface MockResource {
  name: string;
  amount: number;
  max: number;
  enabled: boolean;
}

export interface MockProcess {
  name: string;
  running: boolean;
  inputs: Record<string, number>;
  outputs: Record<string, number>;
}

export interface MockPart {
  name: string;
  title: string;
  tag: string;
  parent: number | null;
  resources: MockResource[];
  /** Constant electric draw while present (probe cores, avionics), EC/s. */
  idleDraw?: number;
  wheel?: { active: boolean; broken: boolean };
  engine?: { active: boolean; gimballed: boolean; gimbalLocked: boolean; thrustLimit: number };
  solar?: { deployable: boolean; deployed: boolean; output: number; energyFlow: number };
  antenna?: { deployable: boolean; deployed: boolean };
  radiator?: { deployable: boolean; deployed: boolean };
  light?: { active: boolean };
  /** Stock converters (fuel cells): ModuleResourceConverter. */
  converters?: MockProcess[];
  /** Kerbalism ProcessController modules (title + running field). */
  processes?: MockProcess[];
  crossfeed?: { enabled: boolean };
  /** `on`: the resources it is set to drain. */
  drain?: { resources: string[]; active: boolean; on: string[]; rate: number };
  /** Electric output when present (RTG), EC/s. */
  rtg?: number;
}

interface Transfer {
  from: number;
  to: number;
  resource: string;
  remaining: number;
  moved: number;
  done: boolean;
}

const EC = "ElectricCharge";
const WHEEL_DRAW = 0.06;
const ANTENNA_DRAW = 0.04;
const LIGHT_DRAW = 0.04;

export class MockPartsSim {
  readonly transfers: Transfer[] = [];
  /** Crew consumption per second (Kerbalism-style), for crewed craft. */
  crewLoad: Record<string, number> = {};

  constructor(
    readonly parts: MockPart[],
    /** 0..1 sunlight on the panels (orbit shadow). */
    private readonly sun: () => number = () => 1,
  ) {}

  total(res: string, onlyEnabled = true): { amount: number; max: number } {
    let amount = 0;
    let max = 0;
    for (const p of this.parts)
      for (const r of p.resources)
        if (r.name === res && (r.enabled || !onlyEnabled)) {
          amount += r.amount;
          max += r.max;
        }
    return { amount, max };
  }

  names(): string[] {
    return [...new Set(this.parts.flatMap((p) => p.resources.map((r) => r.name)))];
  }

  powered(): boolean {
    return this.total(EC).amount > 0.01;
  }

  /** Draw up to `amount` of `res` from flow-enabled parts, proportionally. Returns how much was drawn. */
  draw(res: string, amount: number): number {
    if (amount <= 0) return 0;
    const pools = this.parts.flatMap((p) => p.resources.filter((r) => r.name === res && r.enabled && r.amount > 0));
    const have = pools.reduce((a, r) => a + r.amount, 0);
    const take = Math.min(have, amount);
    if (take <= 0) return 0;
    for (const r of pools) r.amount = Math.max(0, r.amount - (take * r.amount) / have);
    return take;
  }

  /** Store up to `amount` in flow-enabled parts with room, proportionally to free space. */
  store(res: string, amount: number): number {
    if (amount <= 0) return 0;
    const pools = this.parts.flatMap((p) => p.resources.filter((r) => r.name === res && r.enabled && r.amount < r.max));
    const room = pools.reduce((a, r) => a + (r.max - r.amount), 0);
    const put = Math.min(room, amount);
    if (put <= 0) return 0;
    for (const r of pools) r.amount = Math.min(r.max, r.amount + (put * (r.max - r.amount)) / room);
    return put;
  }

  private runProcess(p: MockProcess, dt: number) {
    if (!p.running) return;
    // limited by the scarcest input
    let f = 1;
    for (const [res, rate] of Object.entries(p.inputs)) {
      const have = this.total(res).amount;
      f = Math.min(f, rate > 0 ? have / (rate * dt) : 1);
    }
    f = Math.max(0, Math.min(1, f));
    if (f <= 0) return;
    for (const [res, rate] of Object.entries(p.inputs)) this.draw(res, rate * dt * f);
    for (const [res, rate] of Object.entries(p.outputs)) this.store(res, rate * dt * f);
  }

  startTransfer(from: number, to: number, resource: string, amount: number): Transfer {
    const t: Transfer = { from, to, resource, remaining: Math.max(0, amount), moved: 0, done: false };
    this.transfers.push(t);
    return t;
  }

  /**
   * One step. `extra` adds loads from outside the parts (rover motors: { ElectricCharge: 1.2 }).
   * Returns the electric balance (EC/s) for logging.
   */
  step(dt: number, extra: Record<string, number> = {}): number {
    if (dt <= 0) return 0;
    let make = 0;
    let use = 0;
    const sun = this.sun();
    for (const p of this.parts) {
      if (p.idleDraw) use += p.idleDraw;
      if (p.wheel?.active && !p.wheel.broken) use += WHEEL_DRAW;
      if (p.antenna && (p.antenna.deployed || !p.antenna.deployable)) use += ANTENNA_DRAW;
      if (p.light?.active) use += LIGHT_DRAW;
      if (p.rtg) make += p.rtg;
      if (p.solar) {
        const out = p.solar.deployed || !p.solar.deployable ? p.solar.output * sun : 0;
        p.solar.energyFlow = out;
        make += out;
      }
    }
    use += extra[EC] ?? 0;
    this.store(EC, make * dt);
    this.draw(EC, use * dt);
    for (const [res, rate] of Object.entries(extra)) if (res !== EC) this.draw(res, rate * dt);
    for (const [res, rate] of Object.entries(this.crewLoad)) {
      if (rate > 0) this.draw(res, rate * dt);
      else this.store(res, -rate * dt);
    }
    for (const p of this.parts) {
      for (const c of p.converters ?? []) this.runProcess(c, dt);
      for (const c of p.processes ?? []) this.runProcess(c, dt);
    }
    // drain valves empty their parent part, flow lock or not
    for (const p of this.parts) {
      const d = p.drain;
      if (!d?.active || !d.on.length || p.parent === null) continue;
      for (const r of this.parts[p.parent].resources) if (d.on.includes(r.name)) r.amount = Math.max(0, r.amount - d.rate * dt);
    }
    for (const t of this.transfers) {
      if (t.done) continue;
      const a = this.parts[t.from]?.resources.find((r) => r.name === t.resource);
      const b = this.parts[t.to]?.resources.find((r) => r.name === t.resource);
      if (!a || !b) {
        t.done = true;
        continue;
      }
      const step = Math.min(t.remaining, a.amount, b.max - b.amount, 25 * dt);
      a.amount -= step;
      b.amount += step;
      t.moved += step;
      t.remaining -= step;
      if (t.remaining <= 1e-6 || step <= 1e-9) t.done = true;
    }
    return make - use;
  }

  /** Index of a part by tag (first match), for scripted setups. */
  byTag(tag: string): number {
    return this.parts.findIndex((p) => p.tag === tag);
  }
}

// ---------- the mock fleet's parts ----------

const res = (name: string, max: number, amount = max): MockResource => ({ name, amount, max, enabled: true });
const valve = (parent: number, resources: string[]): MockPart => ({
  name: "ReleaseValve",
  title: "FTE-1 Drain Valve",
  tag: "",
  parent,
  resources: [],
  drain: { resources, active: false, on: [], rate: 2 },
});

/** Rover R-1: crewed, two battery banks (B has a drain valve), fixed solar panel, wheel, antenna, lights, scrubber. */
export function roverParts(): MockPart[] {
  return [
    {
      name: "landerCabinSmall",
      title: "Mk1 Lander Can",
      tag: "cabin",
      parent: null,
      idleDraw: 0.05,
      resources: [res(EC, 50), res("Food", 50), res("Water", 30), res("Oxygen", 200), res("CarbonDioxide", 200, 0), res("WasteWater", 30, 4), res("Waste", 30, 2)],
      processes: [
        { name: "Scrubber", running: true, inputs: { [EC]: 0.18, CarbonDioxide: 0.0055 }, outputs: { Oxygen: 0.0055 } },
        { name: "Water Recycler", running: true, inputs: { [EC]: 0.12, WasteWater: 0.002 }, outputs: { Water: 0.0018 } },
        { name: "Waste Processor", running: false, inputs: { [EC]: 0.1, Waste: 0.001 }, outputs: { Food: 0.0005 } },
      ],
      light: { active: false },
    },
    { name: "batteryBankMini", title: "Z-400 Rechargeable Battery", tag: "battery-A", parent: 0, resources: [res(EC, 400)] },
    { name: "batteryBankMini", title: "Z-400 Rechargeable Battery", tag: "battery-B", parent: 0, resources: [res(EC, 400)] },
    valve(2, [EC]),
    { name: "solarPanels5", title: "OX-STAT Photovoltaic Panels", tag: "solar", parent: 0, resources: [], solar: { deployable: false, deployed: true, output: 0.35, energyFlow: 0 } },
    { name: "asasmodule1-2", title: "Small Inline Reaction Wheel", tag: "wheel", parent: 0, resources: [], wheel: { active: true, broken: false } },
    { name: "longAntenna", title: "Communotron 16", tag: "antenna", parent: 0, resources: [], antenna: { deployable: true, deployed: true } },
    { name: "spotLight1", title: "Illuminator Mk1", tag: "lights", parent: 0, resources: [], light: { active: false } },
    // Kerbalism-style titles: rich-text markup with an invisible sort prefix, and no name tags (identical titles).
    { name: "kerbalism-container-inline-125", title: "<size=1><color=#00000000>07</color></size>Life Support Supply Box, small", tag: "", parent: 0, resources: [res("Food", 120), res("Water", 60), res("Oxygen", 400)] },
    { name: "kerbalism-container-inline-125", title: "<size=1><color=#00000000>07</color></size>Life Support Supply Box, small", tag: "", parent: 0, resources: [res("Food", 120), res("Water", 60), res("Oxygen", 400)] },
  ];
}

/** Relay Sat 1: two banks (B with drain valve), two deployable panels (shadowed in part of the orbit), fuel cell + tank, wheel, two antennas. */
export function relayParts(): MockPart[] {
  return [
    { name: "probeCoreOcto2", title: "Probodobodyne OKTO2", tag: "core", parent: null, idleDraw: 0.03, resources: [res(EC, 5)], wheel: { active: true, broken: false } },
    { name: "batteryPack", title: "Z-200 Battery Bank", tag: "battery-A", parent: 0, resources: [res(EC, 200)] },
    { name: "batteryPack", title: "Z-200 Battery Bank", tag: "battery-B", parent: 0, resources: [res(EC, 200)] },
    valve(2, [EC]),
    { name: "solarPanels4", title: "OX-4L Photovoltaic Panels", tag: "solar-1", parent: 0, resources: [], solar: { deployable: true, deployed: true, output: 0.7, energyFlow: 0 } },
    { name: "solarPanels4", title: "OX-4L Photovoltaic Panels", tag: "solar-2", parent: 0, resources: [], solar: { deployable: true, deployed: true, output: 0.7, energyFlow: 0 } },
    {
      name: "FuelCell",
      title: "Fuel Cell",
      tag: "fuel-cell",
      parent: 0,
      resources: [],
      converters: [{ name: "Fuel Cell", running: false, inputs: { LiquidFuel: 0.0016875, Oxidizer: 0.0020625 }, outputs: { [EC]: 1.5 } }],
    },
    { name: "miniFuelTank", title: "Oscar-B Fuel Tank", tag: "fc-tank", parent: 0, resources: [res("LiquidFuel", 18), res("Oxidizer", 22)] },
    valve(7, ["LiquidFuel", "Oxidizer"]),
    { name: "HighGainAntenna5", title: "HG-5 High Gain Antenna", tag: "dish", parent: 0, resources: [], antenna: { deployable: true, deployed: true } },
    { name: "longAntenna", title: "Communotron 16", tag: "omni", parent: 0, resources: [], antenna: { deployable: true, deployed: false } },
  ];
}

/** Kerbal X-2: three tanks (tank-3 with a drain valve), gimballed engine, crossfeed decoupler, pod battery + wheel. */
export function kerbalX2Parts(): MockPart[] {
  return [
    { name: "mk1pod.v2", title: "Mk1 Command Pod", tag: "pod", parent: null, idleDraw: 0.03, resources: [res(EC, 50), res("MonoPropellant", 10)], wheel: { active: true, broken: false } },
    { name: "batteryBankMini", title: "Z-100 Rechargeable Battery Pack", tag: "battery", parent: 0, resources: [res(EC, 100)] },
    { name: "Decoupler.1", title: "TD-12 Decoupler", tag: "decoupler", parent: 0, resources: [], crossfeed: { enabled: false } },
    { name: "fuelTank", title: "FL-T400 Fuel Tank", tag: "tank-1", parent: 2, resources: [res("LiquidFuel", 180), res("Oxidizer", 220)] },
    { name: "fuelTank", title: "FL-T400 Fuel Tank", tag: "tank-2", parent: 3, resources: [res("LiquidFuel", 180), res("Oxidizer", 220)] },
    { name: "fuelTank", title: "FL-T400 Fuel Tank", tag: "tank-3", parent: 4, resources: [res("LiquidFuel", 180), res("Oxidizer", 220)] },
    valve(5, ["LiquidFuel", "Oxidizer"]),
    { name: "liquidEngine2", title: 'LV-T45 "Swivel" Liquid Fuel Engine', tag: "engine", parent: 5, resources: [], engine: { active: false, gimballed: true, gimbalLocked: false, thrustLimit: 1 } },
  ];
}
