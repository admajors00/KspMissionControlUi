import type { SpaceCenter } from "@krpc-org/krpc";
import { type PartCommand, type PartInfo, type PartsDirectory, numberDuplicates, cleanTitle } from "./types";

/**
 * PartsDirectory over kRPC for one vessel. The structure (which parts, which modules) is read once and again
 * whenever the part count changes (staging, docking); each read then refreshes only the values that move.
 *
 * Works in the browser and in Node (the fault engine), with the official @krpc-org/krpc client.
 */

type Vessel = SpaceCenter.Vessel;
type Part = SpaceCenter.Part;

interface PartEntry {
  part: Part;
  id: string;
  name: string;
  title: string;
  tag: string;
  parentId: string | null;
  resources: { r: SpaceCenter.Resource; name: string }[];
  wheel?: SpaceCenter.ReactionWheel;
  engine?: { e: SpaceCenter.Engine; gimballed: boolean };
  solar?: { s: SpaceCenter.SolarPanel; deployable: boolean };
  antenna?: { a: SpaceCenter.Antenna; deployable: boolean };
  radiator?: { r: SpaceCenter.Radiator; deployable: boolean };
  light?: SpaceCenter.Light;
  converters?: { c: SpaceCenter.ResourceConverter; names: string[] };
  processes?: { name: string; running: SpaceCenter.PartField }[];
  crossfeed?: { events: SpaceCenter.PartEvent[] };
  drain?: { d: SpaceCenter.ResourceDrain; resources: SpaceCenter.Resource[]; names: string[]; active: boolean };
}

/** Modules whose switches the switchboards show (others are ignored to keep reads cheap). */
const PROCESS_MODULE = "ProcessController"; // Kerbalism
const CROSSFEED_MODULE = "ModuleToggleCrossfeed";
/**
 * Every read asks for what changes all the time (resource amounts, solar output); every this many reads, and after a
 * command, also for what changes rarely (capacities, flow switches, module states). On a big craft a full read is
 * hundreds of calls, and kRPC answers them on the game's own thread. Streams would be fewer messages, but hundreds of
 * them are evaluated every physics frame, which costs the game more and can't be checked here without KSP.
 */
const FULL_READ_EVERY = 4;

export class KrpcPartsReader implements PartsDirectory {
  private entries: PartEntry[] = [];
  private byId = new Map<string, PartEntry>();
  private partCount = -1;
  private transfers: SpaceCenter.ResourceTransfer[] = [];
  /** Name tags need KSPCommunityPartModules or kOS; without either kRPC throws, so stop asking after the first failure. */
  private tagsAvailable = true;
  /** Each part as last read in full, by id, for the reads in between. */
  private last = new Map<string, PartInfo>();
  private reads = 0;
  /** Something was changed: read everything next time. */
  private stale = true;

  constructor(
    private readonly vessel: Vessel,
    private readonly idOf: (o: object) => string,
    private readonly spaceCenter: SpaceCenter.Service,
  ) {}

  private async structure(all: Part[]): Promise<void> {
    const entries = await Promise.all(all.map((p) => this.describe(p)));
    this.entries = entries.filter((e): e is PartEntry => e !== null);
    this.byId = new Map(this.entries.map((e) => [e.id, e]));
    this.partCount = all.length;
  }

  private async tagOf(part: Part): Promise<string> {
    if (!this.tagsAvailable) return "";
    try {
      return await part.getTag();
    } catch {
      this.tagsAvailable = false; // "KSPCommunityPartModules or kOS is not available"
      return "";
    }
  }

  private async describe(part: Part): Promise<PartEntry | null> {
    const [name, title, tag, parent, resSet, wheel, engine, solar, antenna, radiator, light, conv, drain] = await Promise.all([
      part.getName(),
      part.getTitle().then(cleanTitle),
      this.tagOf(part),
      part.getParent(),
      part.getResources(),
      part.getReactionWheel(),
      part.getEngine(),
      part.getSolarPanel(),
      part.getAntenna(),
      part.getRadiator(),
      part.getLight(),
      part.getResourceConverter(),
      part.getResourceDrain(),
    ]);
    const resources = await Promise.all((await resSet.getAll()).map(async (r) => ({ r, name: await r.getName() })));
    const e: PartEntry = { part, id: this.idOf(part), name, title, tag, parentId: parent ? this.idOf(parent) : null, resources };
    if (wheel) e.wheel = wheel;
    if (engine) e.engine = { e: engine, gimballed: await engine.getGimballed() };
    if (solar) e.solar = { s: solar, deployable: await solar.getDeployable() };
    if (antenna) e.antenna = { a: antenna, deployable: await antenna.getDeployable() };
    if (radiator) e.radiator = { r: radiator, deployable: await radiator.getDeployable() };
    if (light) e.light = light;
    if (conv) {
      const n = await conv.getCount();
      e.converters = { c: conv, names: await Promise.all(Array.from({ length: n }, (_, i) => conv.name(i).then(cleanTitle))) };
    }
    if (drain) {
      const avail = await drain.getAvailableResources();
      e.drain = { d: drain, resources: avail, names: await Promise.all(avail.map((r) => r.getName())), active: false };
    }
    // Part modules with switches kRPC has no class for: Kerbalism processes, crossfeed toggles.
    const modules = await part.getModules();
    for (const m of modules) {
      const mname = await m.getName();
      if (mname === PROCESS_MODULE) {
        const fields = await m.getFieldList();
        const byName = new Map(await Promise.all(fields.map(async (f) => [await f.getName(), f] as const)));
        const running = byName.get("running");
        const titleField = byName.get("title") ?? byName.get("resource");
        if (running) {
          const pname = titleField ? cleanTitle(String(await titleField.getValue())) : "process";
          (e.processes ??= []).push({ name: pname, running });
        }
      } else if (mname === CROSSFEED_MODULE) {
        e.crossfeed = { events: await m.getEventList() };
      }
    }
    const interesting = e.resources.length || e.wheel || e.engine || e.solar || e.antenna || e.radiator || e.light || e.converters || e.processes || e.crossfeed || e.drain;
    return interesting ? e : null;
  }

  async readParts(): Promise<PartInfo[]> {
    const parts = await this.vessel.getParts();
    const all = await parts.getAll();
    if (all.length !== this.partCount) {
      await this.structure(all);
      this.stale = true;
    }
    const full = this.stale || this.reads % FULL_READ_EVERY === 0;
    this.reads++;
    this.stale = false;
    const infos = await Promise.all(
      this.entries.map(async (e) => {
        const prev = this.last.get(e.id);
        const info = !full && prev ? await this.changing(e, prev) : await this.values(e);
        this.last.set(e.id, info);
        return info;
      }),
    );
    return numberDuplicates(infos);
  }

  /** A part's last full read with the values that change all the time brought up to date. */
  private async changing(e: PartEntry, prev: PartInfo): Promise<PartInfo> {
    const [amounts, energyFlow] = await Promise.all([Promise.all(e.resources.map(({ r }) => r.getAmount())), e.solar?.s.getEnergyFlow()]);
    return {
      ...prev,
      tag: e.tag,
      resources: prev.resources.map((r, i) => ({ ...r, amount: amounts[i] ?? r.amount })),
      ...(prev.solar && energyFlow !== undefined ? { solar: { ...prev.solar, energyFlow } } : {}),
    };
  }

  private async values(e: PartEntry): Promise<PartInfo> {
    const resources = await Promise.all(
      e.resources.map(async ({ r, name }) => {
        const [amount, max, enabled] = await Promise.all([r.getAmount(), r.getMax(), r.getEnabled()]);
        return { name, amount, max, enabled };
      }),
    );
    const info: PartInfo = { id: e.id, name: e.name, title: e.title, tag: e.tag, parentId: e.parentId, resources };
    const jobs: Promise<unknown>[] = [];
    if (e.wheel) {
      const w = e.wheel;
      jobs.push(Promise.all([w.getActive(), w.getBroken()]).then(([active, broken]) => (info.wheel = { active, broken })));
    }
    if (e.engine) {
      const { e: en, gimballed } = e.engine;
      jobs.push(
        Promise.all([en.getActive(), gimballed ? en.getGimbalLocked() : Promise.resolve(false), en.getThrustLimit()]).then(
          ([active, gimbalLocked, thrustLimit]) => (info.engine = { active, gimballed, gimbalLocked, thrustLimit }),
        ),
      );
    }
    if (e.solar) {
      const { s, deployable } = e.solar;
      jobs.push(Promise.all([s.getDeployed(), s.getEnergyFlow()]).then(([deployed, energyFlow]) => (info.solar = { deployable, deployed, energyFlow })));
    }
    if (e.antenna) {
      const { a, deployable } = e.antenna;
      jobs.push(a.getDeployed().then((deployed) => (info.antenna = { deployable, deployed })));
    }
    if (e.radiator) {
      const { r, deployable } = e.radiator;
      jobs.push(r.getDeployed().then((deployed) => (info.radiator = { deployable, deployed })));
    }
    if (e.light) jobs.push(e.light.getActive().then((active) => (info.light = { active })));
    if (e.converters) {
      const { c, names } = e.converters;
      jobs.push(Promise.all(names.map((_, i) => c.active(i))).then((act) => (info.converters = names.map((name, i) => ({ name, active: act[i] })))));
    }
    if (e.processes) {
      jobs.push(Promise.all(e.processes.map((p) => p.running.getBoolValue())).then((run) => (info.processes = e.processes!.map((p, i) => ({ name: p.name, running: run[i] })))));
    }
    if (e.crossfeed) jobs.push(e.part.getCrossfeed().then((enabled) => (info.crossfeed = { enabled })));
    if (e.drain) info.drain = { resources: e.drain.names, active: e.drain.active };
    await Promise.all(jobs);
    return info;
  }

  private entry(id: string): PartEntry {
    const e = this.byId.get(id);
    if (!e) throw new Error("PART NOT FOUND (STAGED OR DOCKED?)");
    return e;
  }

  async apply(cmd: PartCommand): Promise<void> {
    if (this.partCount < 0) await this.readParts();
    this.stale = true; // show what the command did on the next read
    switch (cmd.op) {
      case "flow": {
        const r = this.entry(cmd.part).resources.find((x) => x.name === cmd.resource);
        if (!r) throw new Error(`NO ${cmd.resource} IN PART`);
        return r.r.setEnabled(cmd.enabled);
      }
      case "wheel":
        return need(this.entry(cmd.part).wheel, "NO REACTION WHEEL").setActive(cmd.active);
      case "engine":
        return need(this.entry(cmd.part).engine, "NO ENGINE").e.setActive(cmd.active);
      case "gimbalLock":
        return need(this.entry(cmd.part).engine, "NO ENGINE").e.setGimbalLocked(cmd.locked);
      case "thrustLimit":
        return need(this.entry(cmd.part).engine, "NO ENGINE").e.setThrustLimit(Math.max(0, Math.min(1, cmd.value)));
      case "solar":
        return need(this.entry(cmd.part).solar, "NO SOLAR PANEL").s.setDeployed(cmd.deployed);
      case "antenna":
        return need(this.entry(cmd.part).antenna, "NO ANTENNA").a.setDeployed(cmd.deployed);
      case "radiator":
        return need(this.entry(cmd.part).radiator, "NO RADIATOR").r.setDeployed(cmd.deployed);
      case "light":
        return need(this.entry(cmd.part).light, "NO LIGHT").setActive(cmd.active);
      case "converter": {
        const c = need(this.entry(cmd.part).converters, "NO CONVERTER").c;
        return cmd.active ? c.start(cmd.index) : c.stop(cmd.index);
      }
      case "process": {
        const p = need(this.entry(cmd.part).processes?.find((x) => x.name === cmd.name), "NO SUCH PROCESS");
        return p.running.setBoolValue(cmd.running);
      }
      case "crossfeed": {
        const e = this.entry(cmd.part);
        const events = need(e.crossfeed, "NO CROSSFEED TOGGLE").events;
        if ((await e.part.getCrossfeed()) === cmd.enabled) return;
        const want = cmd.enabled ? /enable/i : /disable/i;
        for (const ev of events) if (want.test(await ev.getGuiName())) return ev.trigger();
        throw new Error("CROSSFEED EVENT NOT FOUND");
      }
      case "transfer": {
        const from = this.entry(cmd.from).part;
        const to = this.entry(cmd.to).part;
        const t = await this.spaceCenter.ResourceTransfer.start(from, to, cmd.resource, cmd.amount);
        this.transfers.push(t);
        if (this.transfers.length > 20) void this.transfers.shift()?.remove().catch(() => {});
        return;
      }
      case "tag": {
        const e = this.entry(cmd.part);
        if (!this.tagsAvailable) throw new Error("NAME TAGS NEED THE KSPCOMMUNITYPARTMODULES OR KOS MOD");
        await e.part.setTag(cmd.tag);
        e.tag = cmd.tag;
        return;
      }
      case "drain": {
        const dr = need(this.entry(cmd.part).drain, "NO DRAIN VALVE");
        const want = cmd.resource.split(",").map((x) => x.trim()).filter(Boolean);
        for (const w of want) if (!dr.names.includes(w)) throw new Error(`DRAIN VALVE CAN'T DRAIN ${w}`);
        if (cmd.active) {
          for (let i = 0; i < dr.resources.length; i++) await dr.d.setResource(dr.resources[i], want.includes(dr.names[i]));
          if (cmd.rate !== undefined) await dr.d.setRate(cmd.rate);
          await dr.d.start();
        } else await dr.d.stop();
        dr.active = cmd.active;
        return;
      }
    }
  }
}

function need<T>(v: T | undefined | null, msg: string): T {
  if (v === undefined || v === null) throw new Error(msg);
  return v;
}
