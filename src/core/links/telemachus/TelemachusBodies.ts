import type { OrbitState } from "../../../../shared/domain/kepler";
import { K } from "../../api/keys";
import { asNumber } from "../../api/protocol";
import type { BodyInfo, OrbitDirectory, TelemetrySource } from "../types";
import { readOnce } from "./TelemachusTargets";

/** Bodies and their orbits through Telemachus (`b.*[i]`). It can't report other craft; those need kRPC. */
export class TelemachusBodies implements OrbitDirectory {
  constructor(
    private readonly link: TelemetrySource,
    private readonly timeoutMs = 3000,
  ) {}

  async listBodies(): Promise<BodyInfo[]> {
    const n = Number((await readOnce(this.link, ["b.number"], this.timeoutMs))["b.number"]);
    if (!Number.isInteger(n) || n <= 0) return [];
    const all = Array.from({ length: Math.min(n, 200) }, (_, i) => i);
    const about = await this.read(all, ["name", "referenceBody", "radius", "maxAtmosphere", "rotationPeriod", "rotationAngle", "o.gravParameter"]);
    const name = (i: number, key = "name") => String(about.text(i, key) ?? "");
    // The star goes round nothing: asking for its orbit only gets errors
    const orbiting = all.filter((i) => name(i, "referenceBody") && name(i, "referenceBody") !== name(i));
    const orbits = await this.read(orbiting, ["o.sma", "o.eccentricity", "o.inclination", "o.lan", "o.argumentOfPeriapsis", "o.timeToPe", "o.period"]);

    const orbitOf = (i: number): OrbitState | null => {
      const [sma, ecc, inc, lan, argPe, toPe, period] = ["o.sma", "o.eccentricity", "o.inclination", "o.lan", "o.argumentOfPeriapsis", "o.timeToPe", "o.period"].map((k) => orbits.num(i, k) ?? NaN);
      const state = { body: name(i, "referenceBody"), sma, ecc, inc, lan, argPe, m0: (-360 * toPe) / period, ut: orbits.ut, motion: 360 / period };
      return Object.values(state).every((v) => typeof v === "string" || Number.isFinite(v)) ? state : null;
    };
    return all.flatMap((i) => {
      const radius = about.num(i, "radius");
      if (!name(i) || !radius) return [];
      const angle = about.num(i, "rotationAngle");
      return [
        {
          name: name(i),
          radius,
          atmosphere: about.num(i, "maxAtmosphere") || undefined,
          rotation: about.num(i, "rotationPeriod"),
          spin: angle === undefined ? undefined : { ut: about.ut, angle },
          orbit: orbiting.includes(i) ? orbitOf(i) : null,
          // the body's own gravity, despite the "o." (the star's too)
          mu: about.num(i, "o.gravParameter") || undefined,
        },
      ];
    });
  }

  /** Read `b.<field>[i]` for each body, with the time they were true. */
  private async read(bodies: number[], fields: string[]) {
    const key = (i: number, f: string) => `b.${f}[${i}]`;
    const got = await readOnce(this.link, [K.ut, ...bodies.flatMap((i) => fields.map((f) => key(i, f)))], this.timeoutMs);
    return {
      ut: asNumber(got[K.ut]) ?? NaN,
      num: (i: number, f: string) => asNumber(got[key(i, f)]),
      text: (i: number, f: string) => got[key(i, f)],
    };
  }
}
