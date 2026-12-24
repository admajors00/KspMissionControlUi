import type { SpaceCenter } from "@krpc-org/krpc";
import type { KrpcSession } from "../../../../shared/krpc/session";
import type { LatLon, SurfaceDirectory, SurfacePosition, SurfaceWaypoint } from "../types";

/** Craft positions, terrain heights and waypoints, through kRPC. */
export class KrpcSurface implements SurfaceDirectory {
  /** The bodies of the current session, by name (the session's own objects: they mean nothing to another). */
  private bodies: { session: KrpcSession; byName: Promise<Map<string, SpaceCenter.CelestialBody>> } | null = null;

  constructor(
    private readonly session: () => KrpcSession | null,
    private readonly vessel: (id: string) => SpaceCenter.Vessel | undefined,
  ) {}

  async craftPositions(ids: readonly string[]): Promise<Record<string, SurfacePosition>> {
    const rows = await Promise.all(
      ids.map(async (id) => {
        try {
          const v = this.vessel(id);
          if (!v) return [];
          // Latitude and longitude don't depend on the frame; the surface frame is the cheapest to ask for
          const [flight, orbit] = await Promise.all([v.getSurfaceReferenceFrame().then((f) => v.flight(f)), v.getOrbit()]);
          const [lat, lon, altitude, body] = await Promise.all([flight.getLatitude(), flight.getLongitude(), flight.getMeanAltitude(), orbit.getBody().then((b) => b.getName())]);
          return [lat, lon, altitude].every(Number.isFinite) ? [[id, { lat, lon, altitude, body }] as const] : [];
        } catch {
          return []; // destroyed or recovered while we asked
        }
      }),
    );
    return Object.fromEntries(rows.flat());
  }

  async terrain(body: string, points: readonly LatLon[]): Promise<number[]> {
    const b = await this.body(body);
    return Promise.all(points.map((p) => b.bedrockHeight(p.lat, p.lon)));
  }

  async biomes(body: string, points: readonly LatLon[]): Promise<string[]> {
    const b = await this.body(body);
    return Promise.all(points.map((p) => b.biomeAt(p.lat, p.lon)));
  }

  async hasOcean(body: string): Promise<boolean> {
    return (await this.body(body)).getHasOcean();
  }

  async waypoints(): Promise<SurfaceWaypoint[]> {
    const s = this.session();
    if (!s) return [];
    const list = await (await s.spaceCenter.getWaypointManager()).getWaypoints();
    const rows = await Promise.all(
      list.map(async (w) => {
        const [name, body, lat, lon] = await Promise.all([w.getName(), w.getBody().then((b) => b.getName()), w.getLatitude(), w.getLongitude()]);
        return { name, body, lat, lon };
      }),
    );
    return rows.filter((w) => Number.isFinite(w.lat) && Number.isFinite(w.lon));
  }

  async launchSites(): Promise<SurfaceWaypoint[]> {
    const s = this.session();
    if (!s) return [];
    const sites = await s.spaceCenter.getLaunchSites();
    const rows = await Promise.all(sites.map(async (x) => ({ name: x.name, body: await x.body.getName(), lat: x.latitude, lon: x.longitude })));
    return rows.filter((w) => Number.isFinite(w.lat) && Number.isFinite(w.lon)); // a site with no spawn point has NaN
  }

  private async body(name: string): Promise<SpaceCenter.CelestialBody> {
    const s = this.session();
    if (!s) throw new Error("kRPC is not connected");
    if (this.bodies?.session !== s) {
      const byName = s.spaceCenter.getBodies().catch((e: unknown) => {
        this.bodies = null; // ask again next time
        throw e;
      });
      this.bodies = { session: s, byName };
    }
    const b = (await this.bodies.byName).get(name);
    if (!b) throw new Error(`No body called ${name}`);
    return b;
  }
}
