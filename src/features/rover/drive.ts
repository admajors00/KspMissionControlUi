/**
 * Driving a rover like a car: the pure part. DriveControl.ts sends it.
 *
 * KSP drives wheels with their own inputs, wheelThrottle (+1 forward) and wheelSteer (+1 left), not with
 * pitch and yaw. (Pitch and yaw only turn the reaction wheels, which is why fly-by-wire "drives" a rover by
 * spinning it in place.) Telemachus can't set wheel inputs, so these go through kRPC.
 *
 * Keys (while the keyboard is armed in drive mode):
 *   W/S forward/back · A/D steer left/right · B hold brakes · C cruise on/off at the current speed
 *   Caps Lock = gentle (half throttle and half steering).
 */
export interface DriveOutput {
  throttle: number;
  steer: number;
}

export const NEUTRAL: DriveOutput = { throttle: 0, steer: 0 };

const GENTLE = 0.5;
/** Per 100 ms tick. Throttle eases in; steering eases in and recentres a bit faster. */
const THROTTLE_RAMP = 0.2;
const STEER_RAMP = 0.25;
const STEER_CENTRE = 0.4;

/** Key targets from held keys. `limit` is the motor limit (0..1) set on the ROVER station. */
export function driveTargets(held: readonly string[], gentle: boolean, limit = 1): DriveOutput {
  let throttle = 0;
  let steer = 0;
  if (held.includes("w")) throttle += 1;
  if (held.includes("s")) throttle -= 1;
  if (held.includes("a")) steer += 1;
  if (held.includes("d")) steer -= 1;
  const g = gentle ? GENTLE : 1;
  return { throttle: throttle * g * clamp01(limit), steer: steer * g };
}

/** One ramp step from the current output toward the target. */
export function stepDrive(cur: DriveOutput, target: DriveOutput): DriveOutput {
  const toward = (c: number, t: number, rate: number) => (Math.abs(t - c) <= rate ? t : c + Math.sign(t - c) * rate);
  const centring = Math.abs(target.steer) < Math.abs(cur.steer) && Math.sign(target.steer) !== -Math.sign(cur.steer) ? STEER_CENTRE : STEER_RAMP;
  return { throttle: toward(cur.throttle, target.throttle, THROTTLE_RAMP), steer: toward(cur.steer, target.steer, centring) };
}

/**
 * Cruise control: wheel throttle that holds `target` m/s, from the current ground speed. Proportional with a
 * small feed-forward, limited to the motor limit; a little reverse torque is allowed for downhills.
 */
export function cruiseThrottle(target: number, speed: number, limit = 1): number {
  const err = target - speed;
  const ff = Math.min(0.35, target * 0.025);
  return Math.max(-0.3, Math.min(clamp01(limit), ff + err * 0.35));
}

function clamp01(v: number) {
  return Math.max(0, Math.min(1, v));
}

/** Metres east/north of `origin` (lat, lon in degrees) on a body of radius `r`. */
export function toLocalMetres(origin: [number, number], p: [number, number], r: number): [number, number] {
  const rad = Math.PI / 180;
  let dLon = p[1] - origin[1];
  dLon = ((dLon + 540) % 360) - 180;
  return [dLon * rad * r * Math.cos(origin[0] * rad), (p[0] - origin[0]) * rad * r];
}
