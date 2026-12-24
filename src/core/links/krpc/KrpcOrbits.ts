import type { SpaceCenter } from "@krpc-org/krpc";
import type { OrbitState } from "../../../../shared/domain/kepler";
import type { KrpcSession } from "../../../../shared/krpc/session";
import { SharedRequest } from "../../lib/shared";
import type { BodyInfo, OrbitDirectory } from "../types";

const DEG = 180 / Math.PI;

/** Orbits of every body and any craft, through kRPC. */
export class KrpcOrbits implements OrbitDirectory {
  /** Bodies don't change during a game: read once per connection (about 6 calls a body), shared by every caller. */
  private readonly bodies = new SharedRequest<BodyInfo[]>(Infinity);

  constructor(
    private readonly session: () => KrpcSession | null,
    private readonly vessel: (id: string) => SpaceCenter.Vessel | undefined,
  ) {}

  listBodies(): Promise<BodyInfo[]> {
    const s = this.session();
    return s ? this.bodies.get(s, () => readBodies(s)) : Promise.resolve([]);
  }

  async craftOrbits(ids: readonly string[]): Promise<Record<string, OrbitState>> {
    const rows = await Promise.all(
      ids.map(async (id) => {
        try {
          const v = this.vessel(id);
          const o = v && (await read(await v.getOrbit()));
          return o ? ([[id, o]] as const) : [];
        } catch {
          return []; // destroyed or recovered while we asked
        }
      }),
    );
    return Object.fromEntries(rows.flat());
  }
}

/** Null when the numbers don't make an orbit that can be followed. */
async function read(o: SpaceCenter.Orbit): Promise<OrbitState | null> {
  const around = await o.getBody();
  const [body, sma, ecc, inc, lan, argPe, m0, ut, period] = await Promise.all([
    around.getName(),
    o.getSemiMajorAxis(),
    o.getEccentricity(),
    o.getInclination(),
    o.getLongitudeOfAscendingNode(),
    o.getArgumentOfPeriapsis(),
    o.getMeanAnomalyAtEpoch(),
    o.getEpoch(),
    o.getPeriod(),
  ]);
  // an escape trajectory has no period
  const motion = ecc < 1 ? 360 / period : Math.sqrt((await around.getGravitationalParameter()) / Math.abs(sma) ** 3) * DEG;
  const state: OrbitState = { body, sma, ecc, inc: inc * DEG, lan: lan * DEG, argPe: argPe * DEG, m0: m0 * DEG, ut, motion };
  return Object.values(state).every((v) => typeof v === "string" || Number.isFinite(v)) ? state : null;
}

/** Every body's size, rotation and orbit. */
async function readBodies(s: KrpcSession): Promise<BodyInfo[]> {
  const bodies = await s.spaceCenter.getBodies();
  return Promise.all(
    [...bodies].map(async ([name, b]): Promise<BodyInfo> => {
      const [radius, atmosphere, rotation, initial, orbit, mu] = await Promise.all([
        b.getEquatorialRadius(),
        b.getAtmosphereDepth(),
        b.getRotationalPeriod(),
        b.getInitialRotation(),
        b.getOrbit(),
        b.getGravitationalParameter(),
      ]);
      return { name, radius, atmosphere: atmosphere || undefined, rotation, spin: { ut: 0, angle: initial * DEG }, orbit: orbit && (await read(orbit)), mu: mu || undefined };
    }),
  );
}
