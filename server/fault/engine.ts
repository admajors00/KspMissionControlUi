import type { ArmSpec, EventTrigger, FaultView, MissionEvent, SwitchboardKind } from "../../shared/ops/protocol";
import type { PartCommand, PartInfo } from "../../shared/parts/types";
import type { ScenarioRegistry } from "./registry";
import type { CraftTelemetry, FaultContext, GameActions, Scenario } from "./types";

type LogFn = (e: Omit<MissionEvent, "id" | "at">) => void;

interface Fault {
  view: FaultView;
  spec: ArmSpec;
  scenario?: Scenario;
  ctx?: FaultContext;
  sawOrbit?: boolean;
}

interface TickCache {
  parts: Map<string, Promise<PartInfo[]>>;
  tel: Map<string, Promise<CraftTelemetry>>;
}

export interface EngineOptions {
  now?: () => number;
  random?: () => number;
}

/** Which switchboard's actions count as "working on" a system, for the debrief's first-action time. */
const SYSTEM_BOARDS: Record<string, SwitchboardKind[]> = {
  power: ["power", "life"],
  propulsion: ["propellant"],
  attitude: ["power", "propellant"],
  comms: ["comms"],
  thermal: ["power"],
  life: ["life", "power"],
};

/**
 * Runs SimSup's faults: waits for each one's trigger, starts its scenario, ticks it once a second, notes when
 * the team first reports and first acts, and stops it when it clears or SimSup cancels it. Optional brownout
 * cascade: on a craft with an active fault, charge under 10% shuts down its reaction wheels until it's back
 * over 25%.
 */
/** Shown on a fault while its craft is out of physics range. */
export const UNLOADED = "WAITING: CRAFT NOT LOADED (MAKE IT ACTIVE OR COME WITHIN ~2.5 KM)";

export class FaultEngine {
  private faults: Fault[] = [];
  private seq = 0;
  private cascade = false;
  private cascadeHeld = new Map<string, Set<string>>(); // craftId → wheel part ids we switched off
  private ticking = false;
  private readonly now: () => number;
  private readonly random: () => number;

  constructor(
    private readonly registry: ScenarioRegistry,
    private readonly game: () => GameActions | null,
    private readonly log: LogFn,
    private readonly changed: () => void,
    opts: EngineOptions = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.random = opts.random ?? Math.random;
  }

  views(): FaultView[] {
    return this.faults.map((f) => ({ ...f.view }));
  }

  setCascade(on: boolean) {
    this.cascade = on;
    this.changed();
  }
  getCascade() {
    return this.cascade;
  }

  arm(spec: ArmSpec): FaultView {
    const scenario = spec.scenario === "random" ? undefined : this.registry.get(spec.scenario);
    if (spec.scenario !== "random" && !scenario) throw new Error(`unknown scenario ${spec.scenario}`);
    const id = `F${++this.seq}`;
    const view: FaultView = {
      id,
      scenario: spec.scenario,
      title: scenario?.info.title ?? "Random fault",
      craftName: spec.craftName,
      phase: "armed",
      trigger: spec.trigger,
      armedAt: this.now(),
    };
    this.faults.push({ view, spec, scenario });
    this.log({ kind: "fault", faultId: id, craft: spec.craftName, secret: true, text: `ARMED ${view.title} on ${spec.craftName} (${describeTrigger(spec)})` });
    this.changed();
    return view;
  }

  async cancel(id: string) {
    const f = this.find(id);
    if (!f || ["cleared", "cancelled", "failed"].includes(f.view.phase)) return;
    if (f.ctx && f.scenario && (f.view.phase === "active" || f.view.phase === "isolated")) await f.scenario.stop(f.ctx).catch(() => {});
    f.view.phase = "cancelled";
    f.view.clearedAt = this.now();
    this.log({ kind: "fault", faultId: id, craft: f.view.craftName, secret: true, text: `CANCELLED ${f.view.title}` });
    this.changed();
  }

  /** SimSup declares it fixed ("repaired"): stop holding the part. */
  async clear(id: string) {
    const f = this.find(id);
    if (!f || !(f.view.phase === "active" || f.view.phase === "isolated")) return this.cancel(id);
    if (f.ctx && f.scenario) await f.scenario.stop(f.ctx).catch(() => {});
    f.view.phase = "cleared";
    f.view.clearedAt = this.now();
    this.log({ kind: "fault", faultId: id, craft: f.view.craftName, secret: true, text: `CLEARED by SimSup: ${f.view.title}${f.view.target ? ` (${f.view.target})` : ""}` });
    this.changed();
  }

  /** A station reported an anomaly. */
  noteReport() {
    const t = this.now();
    for (const f of this.faults)
      if ((f.view.phase === "active" || f.view.phase === "isolated") && !f.view.firstReportAt) {
        f.view.firstReportAt = t;
        this.log({ kind: "fault", faultId: f.view.id, craft: f.view.craftName, secret: true, text: `First anomaly report ${secs(t - (f.view.startedAt ?? t))} after ${f.view.title} started` });
      }
    this.changed();
  }

  /** A station worked a switch (`board`) on a craft, optionally on a part labelled `part`. */
  noteAction(craftName: string | undefined, board: SwitchboardKind | undefined, part: string | undefined) {
    const t = this.now();
    for (const f of this.faults) {
      if (!(f.view.phase === "active" || f.view.phase === "isolated") || f.view.firstActionAt) continue;
      if (craftName && craftName !== f.view.craftName) continue;
      const sys = f.scenario?.info.system ?? "";
      const related = (part && part === f.view.target) || (board && (SYSTEM_BOARDS[sys] ?? []).includes(board));
      if (!related) continue;
      f.view.firstActionAt = t;
      this.log({ kind: "fault", faultId: f.view.id, craft: f.view.craftName, secret: true, text: `First team action on ${sys} ${secs(t - (f.view.startedAt ?? t))} after ${f.view.title} started` });
    }
    this.changed();
  }

  private find(id: string) {
    return this.faults.find((f) => f.view.id === id);
  }

  private context(f: Fault, game: GameActions, cache: TickCache): FaultContext {
    const craftId = f.spec.craftId;
    const ctx: FaultContext = {
      craftId,
      params: f.spec.params,
      state: f.ctx?.state ?? {},
      game,
      parts: () => {
        let p = cache.parts.get(craftId);
        if (!p) cache.parts.set(craftId, (p = game.parts(craftId)));
        return p;
      },
      apply: async (cmd: PartCommand) => {
        await game.apply(craftId, cmd);
        cache.parts.delete(craftId); // re-read after a change
      },
      telemetry: () => {
        let t = cache.tel.get(craftId);
        if (!t) cache.tel.set(craftId, (t = game.telemetry(craftId)));
        return t;
      },
      log: (text, secret = true) => this.log({ kind: "fault", faultId: f.view.id, craft: f.view.craftName, secret, text }),
      now: this.now,
    };
    f.ctx = ctx;
    return ctx;
  }

  private triggered(f: Fault, tel: CraftTelemetry): boolean {
    const tr = f.spec.trigger;
    switch (tr.kind) {
      case "now":
        return true;
      case "met":
        return tel.met >= tr.met;
      case "random":
        if (f.view.firesAtMet === undefined) {
          const from = Math.max(tr.from, tel.met);
          const to = Math.max(from, tr.to);
          f.view.firesAtMet = from + this.random() * (to - from);
        }
        return tel.met >= f.view.firesAtMet;
      case "event":
        return this.eventHappened(f, tr.event, tel);
    }
  }

  private eventHappened(f: Fault, ev: EventTrigger, tel: CraftTelemetry): boolean {
    if (tel.situation === "orbiting") f.sawOrbit = true;
    switch (ev.type) {
      case "orbit":
        return tel.situation === "orbiting";
      case "firstBurnAfterOrbit":
        return !!f.sawOrbit && tel.thrust > 0;
      case "altitudeBelow":
        return tel.altitude < ev.meters;
      case "altitudeAbove":
        return tel.altitude > ev.meters;
      case "soi":
        return tel.body.toLowerCase() === ev.body.trim().toLowerCase();
      case "landed":
        return tel.situation === "landed" || tel.situation === "splashed";
    }
  }

  /** Pick a scenario (for "random") and fill empty part parameters with a random candidate. */
  private async resolve(f: Fault, ctx: FaultContext): Promise<Scenario> {
    const parts = await ctx.parts();
    let s = f.scenario;
    if (!s) {
      const options = this.registry.applicable(parts);
      if (!options.length) throw new Error("no scenario fits this craft's parts");
      s = options[Math.floor(this.random() * options.length)];
      f.scenario = s;
      f.view.scenario = s.info.id;
      f.view.title = s.info.title;
      f.spec = { ...f.spec, params: Object.fromEntries(s.info.params.filter((p) => p.default !== undefined).map((p) => [p.key, p.default!])) };
      ctx.params = f.spec.params;
    }
    for (const p of s.info.params)
      if (p.kind === "part" && !ctx.params[p.key]) {
        const c = s.candidates(parts, p.key);
        if (!c.length) throw new Error(`no part on ${f.view.craftName} fits ${s.info.title}`);
        ctx.params[p.key] = c[Math.floor(this.random() * c.length)].id;
      }
    return s;
  }

  /** Once a second (overlapping calls are skipped). */
  async tick(): Promise<void> {
    const game = this.game();
    if (!game || this.ticking) return;
    this.ticking = true;
    const cache: TickCache = { parts: new Map(), tel: new Map() };
    let dirty = false;
    try {
      for (const f of this.faults) {
        const phase = f.view.phase;
        if (phase !== "armed" && phase !== "active" && phase !== "isolated") continue;
        const ctx = this.context(f, game, cache);
        try {
          // An unloaded craft has no parts in memory and KSP isn't simulating them: wait for it to load again
          // (become active, or come within ~2.5 km of the active craft) rather than calling the fault failed.
          if ((await ctx.parts()).length === 0) {
            if (f.view.note !== UNLOADED) {
              f.view.note = UNLOADED;
              dirty = true;
            }
            continue;
          }
          if (f.view.note === UNLOADED) {
            f.view.note = undefined;
            dirty = true;
          }
          if (phase === "armed") {
            const tel = await ctx.telemetry();
            if (!this.triggered(f, tel)) continue;
            const s = await this.resolve(f, ctx);
            f.view.target = await s.target(ctx).catch(() => undefined);
            await s.start(ctx);
            f.view.phase = "active";
            f.view.startedAt = this.now();
            f.view.startedMet = tel.met;
            this.log({ kind: "fault", faultId: f.view.id, craft: f.view.craftName, secret: true, met: tel.met, text: `STARTED ${s.info.title}${f.view.target ? ` on ${f.view.target}` : ""}` });
            dirty = true;
            continue;
          }
          const result = await f.scenario!.tick(ctx);
          if (result === "cleared") {
            await f.scenario!.stop(ctx);
            f.view.phase = "cleared";
            f.view.clearedAt = this.now();
            this.log({ kind: "fault", faultId: f.view.id, craft: f.view.craftName, secret: true, text: `CLEARED ${f.view.title}` });
            dirty = true;
          } else if (result !== phase) {
            f.view.phase = result;
            if (result === "isolated" && !f.view.isolatedAt) f.view.isolatedAt = this.now();
            dirty = true;
          }
        } catch (e) {
          f.view.phase = "failed";
          f.view.note = (e as Error).message;
          this.log({ kind: "fault", faultId: f.view.id, craft: f.view.craftName, secret: true, text: `FAULT ${f.view.title} could not run: ${f.view.note}` });
          dirty = true;
        }
      }
      if (this.cascade) dirty = (await this.brownout(game, cache)) || dirty;
    } finally {
      this.ticking = false;
      if (dirty) this.changed();
    }
  }

  private async brownout(game: GameActions, cache: TickCache): Promise<boolean> {
    let changed = false;
    const crafts = new Set(this.faults.filter((f) => f.view.phase === "active" || f.view.phase === "isolated").map((f) => f.spec.craftId));
    for (const craftId of new Set([...crafts, ...this.cascadeHeld.keys()])) {
      const name = this.faults.find((f) => f.spec.craftId === craftId)?.view.craftName;
      const tel = await (cache.tel.get(craftId) ?? game.telemetry(craftId));
      const frac = tel.ecMax > 0 ? tel.ec / tel.ecMax : 1;
      const held = this.cascadeHeld.get(craftId) ?? new Set<string>();
      if (frac < 0.1 && crafts.has(craftId)) {
        const parts = await (cache.parts.get(craftId) ?? game.parts(craftId));
        for (const p of parts)
          if (p.wheel?.active && !held.has(p.id)) {
            await game.apply(craftId, { op: "wheel", part: p.id, active: false });
            held.add(p.id);
            changed = true;
          }
        if (changed) this.log({ kind: "fault", craft: name, secret: true, text: `BROWNOUT on ${name}: charge ${Math.round(frac * 100)}%, reaction wheels down` });
        this.cascadeHeld.set(craftId, held);
      } else if (held.size && (frac > 0.25 || !crafts.has(craftId))) {
        for (const id of held) await game.apply(craftId, { op: "wheel", part: id, active: true }).catch(() => {});
        this.log({ kind: "fault", craft: name, secret: true, text: `Brownout over on ${name}: reaction wheels back` });
        this.cascadeHeld.delete(craftId);
        changed = true;
      }
    }
    return changed;
  }
}

function secs(ms: number) {
  const s = Math.round(ms / 1000);
  return s >= 90 ? `${Math.floor(s / 60)}m${String(s % 60).padStart(2, "0")}s` : `${s}s`;
}

export function describeTrigger(spec: ArmSpec): string {
  const t = spec.trigger;
  switch (t.kind) {
    case "now":
      return "now";
    case "met":
      return `at MET ${Math.round(t.met)} s`;
    case "random":
      return `random between MET ${Math.round(t.from)}–${Math.round(t.to)} s`;
    case "event": {
      const e = t.event;
      return e.type === "orbit"
        ? "on reaching orbit"
        : e.type === "firstBurnAfterOrbit"
          ? "on the first burn after orbit"
          : e.type === "altitudeBelow"
            ? `below ${e.meters} m`
            : e.type === "altitudeAbove"
              ? `above ${e.meters} m`
              : e.type === "soi"
                ? `on entering ${e.body}'s SOI`
                : "on landing";
    }
  }
}
