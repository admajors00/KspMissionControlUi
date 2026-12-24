import type { KRPC, SpaceCenter } from "@krpc-org/krpc";

/** Remote objects a telemetry entry or command can call into, resolved once per craft (and per SOI). */
export interface CraftHandles {
  vessel: SpaceCenter.Vessel;
  control: SpaceCenter.Control;
  orbit: SpaceCenter.Orbit;
  body: SpaceCenter.CelestialBody;
  resources: SpaceCenter.Resources;
  comms: SpaceCenter.Comms;
  /** Flight in the craft's surface frame: heading, pitch, roll, altitude, atmosphere. */
  flightSurface: SpaceCenter.Flight;
  /** Flight in the body's rotating frame: surface speed and vertical speed. */
  flightBody: SpaceCenter.Flight;
  /** Centred on the craft: x up, y north, z east. */
  surfaceFrame: SpaceCenter.ReferenceFrame;
  /** The body's non-rotating frame, for orbit-frame position and velocity. */
  bodyNonRotating: SpaceCenter.ReferenceFrame;
}

export interface GlobalHandles {
  spaceCenter: SpaceCenter.Service;
  krpc: KRPC.Service;
}

export interface Handles extends GlobalHandles {
  craft: CraftHandles | null;
}

export async function resolveCraftHandles(vessel: SpaceCenter.Vessel): Promise<CraftHandles> {
  const [control, orbit, resources, comms, surfaceFrame] = await Promise.all([
    vessel.getControl(),
    vessel.getOrbit(),
    vessel.getResources(),
    vessel.getComms(),
    vessel.getSurfaceReferenceFrame(),
  ]);
  const body = await orbit.getBody();
  const [bodyRef, bodyNonRotating] = await Promise.all([body.getReferenceFrame(), body.getNonRotatingReferenceFrame()]);
  const [flightSurface, flightBody] = await Promise.all([vessel.flight(surfaceFrame), vessel.flight(bodyRef)]);
  return { vessel, control, orbit, body, resources, comms, flightSurface, flightBody, surfaceFrame, bodyNonRotating };
}
