import { describe, expect, it } from "vitest";
import type { Elements } from "../../../shared/domain/orbit";
import { stateAtUT } from "../../../shared/domain/state";
import { burnAim, targetDirection } from "./aim";

const MU = 3.5316e12;
const near = (got: readonly number[] | null, want: readonly number[]) => {
  expect(got).not.toBeNull();
  got!.forEach((v, i) => expect(v).toBeCloseTo(want[i], 5));
};
/** Circular and equatorial, eastward. */
const at = (sma: number, ta: number, inc = 0): Elements => ({ sma, ecc: 0, inc, lan: 0, argPe: 0, ta });

describe("targetDirection", () => {
  it("points up at a target straight above, and down at one below", () => {
    near(targetDirection(at(700000, 40), at(800000, 40)), [0, 0, 1]);
    near(targetDirection(at(800000, 40), at(700000, 40)), [0, 0, -1]);
  });
  it("points east at a target just ahead", () => {
    near(targetDirection(at(700000, 40), at(700000, 40.0001)), [0, 1, 0]);
  });
  it("points north at a target on a plane tilted that way", () => {
    near(targetDirection(at(700000, 90), at(700000, 90, 0.0001)), [1, 0, 0]);
  });
});

describe("burnAim", () => {
  const orbit = stateAtUT(at(700000, 0), 1000, MU, "Kerbin");
  const period = 360 / orbit.motion;

  it("points along each axis of a burn due now", () => {
    near(burnAim(orbit, [{ ut: 1000, dv: [0, 0, 80] }], 1000), [0, 1, 0]);
    near(burnAim(orbit, [{ ut: 1000, dv: [0, 80, 0] }], 1000), [1, 0, 0]);
    near(burnAim(orbit, [{ ut: 1000, dv: [80, 0, 0] }], 1000), [0, 0, 1]);
  });
  it("gives the direction in space the burn will have, seen from where the craft is now", () => {
    // half a lap on, prograde is the other way; a quarter lap on, it points down from here
    near(burnAim(orbit, [{ ut: 1000 + period / 2, dv: [0, 0, 80] }], 1000), [0, -1, 0]);
    near(burnAim(orbit, [{ ut: 1000 + period / 4, dv: [0, 0, 80] }], 1000), [0, 0, -1]);
  });
  it("uses the earliest node, also while its burn runs past its time", () => {
    const nodes = [{ ut: 3000, dv: [80, 0, 0] as [number, number, number] }, { ut: 1000, dv: [0, 80, 0] as [number, number, number] }];
    near(burnAim(orbit, nodes, 1010), [1, 0, 0]);
    expect(burnAim(orbit, [], 1000)).toBeNull();
  });
});
