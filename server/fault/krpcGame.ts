import type { CraftEntry as CraftListEntry } from "../../shared/ops/protocol";
import type { SpaceCenter } from "@krpc-org/krpc";
import { ELECTRIC_CHARGE } from "../../shared/domain/resources";
import { type KrpcSession, openKrpcSession } from "../../shared/krpc/session";
import { KrpcPartsReader } from "../../shared/parts/krpcParts";
import type { PartCommand, PartInfo } from "../../shared/parts/types";
import type { CraftTelemetry, GameActions } from "./types";

const FLYABLE = new Set(["base", "lander", "plane", "probe", "relay", "rover", "ship", "station", "eva"]);

interface CraftEntry {
  vessel: SpaceCenter.Vessel;
  name: string;
  reader: KrpcPartsReader;
  surface?: SpaceCenter.ReferenceFrame;
}

/**
 * GameActions over the fault engine's own kRPC connection (from the dev server, named "Mission Control
 * Fault Engine" in KSP's kRPC client list). Craft and part ids are this session's, so SimSup picks targets
 * from lists the engine gives it.
 */
export class KrpcGame implements GameActions {
  private crafts = new Map<string, CraftEntry>();

  private constructor(private readonly session: KrpcSession) {}

  static async connect(address: string, port: number): Promise<KrpcGame> {
    const s = await openKrpcSession({ address, port, clientName: "Mission Control Fault Engine" });
    return new KrpcGame(s);
  }

  get closed(): Promise<Error> {
    return this.session.closed;
  }

  close() {
    return this.session.close();
  }

  async craftList(): Promise<CraftListEntry[]> {
    const sc = this.session.spaceCenter;
    const [vessels, active] = await Promise.all([sc.getVessels(), sc.getActiveVessel().catch(() => null)]);
    const activeId = active ? this.session.idOf(active) : null;
    const out: CraftListEntry[] = [];
    const seen = new Set<string>();
    await Promise.all(
      vessels.map(async (v) => {
        const type = (await v.getType()).name;
        if (!FLYABLE.has(type)) return;
        const id = this.session.idOf(v);
        seen.add(id);
        let e = this.crafts.get(id);
        if (!e) {
          e = { vessel: v, name: await v.getName(), reader: new KrpcPartsReader(v, (o) => this.session.idOf(o), this.session.spaceCenter) };
          this.crafts.set(id, e);
        } else e.name = await v.getName();
        // Unloaded craft (out of physics range) have no parts in memory: kRPC returns an empty list.
        const loaded = id === activeId || (await (await v.getParts()).getAll().then((a) => a.length > 0, () => false));
        out.push({ id, name: e.name, active: id === activeId, loaded });
      }),
    );
    for (const id of [...this.crafts.keys()]) if (!seen.has(id)) this.crafts.delete(id);
    // Active craft first, then loaded ones, then the rest by name.
    return out.sort((a, b) => Number(!!b.active) - Number(!!a.active) || Number(!!b.loaded) - Number(!!a.loaded) || a.name.localeCompare(b.name));
  }

  private async craft(id: string): Promise<CraftEntry> {
    let e = this.crafts.get(id);
    if (!e) {
      await this.craftList();
      e = this.crafts.get(id);
    }
    if (!e) throw new Error("craft not found (recovered, destroyed or merged by docking)");
    return e;
  }

  async parts(craftId: string): Promise<PartInfo[]> {
    return (await this.craft(craftId)).reader.readParts();
  }

  async apply(craftId: string, cmd: PartCommand): Promise<void> {
    return (await this.craft(craftId)).reader.apply(cmd);
  }

  async telemetry(craftId: string): Promise<CraftTelemetry> {
    const e = await this.craft(craftId);
    const v = e.vessel;
    e.surface ??= await v.getSurfaceReferenceFrame();
    const [met, situation, flight, orbit, thrust, res] = await Promise.all([v.getMET(), v.getSituation(), v.flight(e.surface), v.getOrbit(), v.getThrust(), v.getResources()]);
    const [altitude, body, ec, ecMax] = await Promise.all([flight.getMeanAltitude(), orbit.getBody().then((b) => b.getName()), res.amount(ELECTRIC_CHARGE), res.max(ELECTRIC_CHARGE)]);
    return { met, situation: situation.name, altitude, body, thrust, ec, ecMax };
  }
}
