/**
 * Viewing the orbit on the 3D map. The geometry itself (elements, positions, the ground track) is in
 * shared/domain/orbit.ts, in the same frame: metres from the body's centre, z along the spin axis.
 */
import { type Elements, positionAt, radiusAt } from "../../../shared/domain/orbit";
import { type Basis, type Vec3, dirFromLatLon } from "../../ui/navballMath";

const RAD = Math.PI / 180;

export interface OrbitMark {
  label: "Ap" | "Pe" | "AN" | "DN";
  pos: Vec3;
  /** Where on the orbit (true anomaly). */
  ta: number;
}

/** Apsides, and where the orbit crosses the equator (when it's tilted enough to say). */
export function orbitMarks(o: Elements): OrbitMark[] {
  const marks: OrbitMark[] = [];
  const add = (label: OrbitMark["label"], ta: number) => {
    // an escape trajectory never reaches the points beyond its asymptotes
    if (1 + o.ecc * Math.cos(ta * RAD) > 0.05) marks.push({ label, pos: positionAt(o, ta), ta });
  };
  if (o.ecc > 0.001) add("Pe", 0);
  if (o.ecc > 0.001 && o.ecc < 1) add("Ap", 180);
  if (o.inc > 0.5 && o.inc < 179.5) {
    add("AN", -o.argPe);
    add("DN", 180 - o.argPe);
  }
  return marks;
}

/** The viewer's axes, looking at the body's centre from above (azimuth, elevation). North stays up. */
export function cameraBasis(azimuth: number, elevation: number): Basis {
  const a = azimuth * RAD, e = elevation * RAD;
  return {
    f: [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)],
    r: [-Math.sin(a), Math.cos(a), 0],
    t: [-Math.sin(e) * Math.cos(a), -Math.sin(e) * Math.sin(a), Math.cos(e)],
  };
}

/** Is a point (viewer's axes, z toward the viewer) inside the body or behind it? */
export function isHidden(p: { x: number; y: number; z: number }, bodyRadius: number): boolean {
  const d2 = bodyRadius * bodyRadius - p.x * p.x - p.y * p.y;
  return d2 > 0 && p.z < Math.sqrt(d2) * 0.9999;
}

/** A point on (or `radius` from the centre over) the body's surface, with the body turned by `spin`. */
export function surfacePoint(lat: number, lon: number, spin: number, radius: number): Vec3 {
  const [x, y, z] = dirFromLatLon(lat, lon + spin);
  return [x * radius, y * radius, z * radius];
}

/** The radius the view must hold: the whole ellipse, or the craft's surroundings on an escape trajectory. */
export function viewExtent(o: Elements | undefined, bodyRadius: number): number {
  const near = bodyRadius * 1.25;
  if (!o) return near;
  return Math.max(near, o.ecc < 1 ? o.sma * (1 + o.ecc) : 1.5 * radiusAt(o, o.ta));
}
