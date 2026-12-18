import { describe, expect, it } from "vitest";
import { stateAtUT } from "./maneuver";
import { type Draft, ManeuverDraft, NEW_DRAFT, afterDelete, anchorTime, draftUT, hasRelativeNodes, nudge, withDraft } from "./maneuverDraft";
import { parseNodes } from "./useFlightPlan";

const MU = 3.5316e12;
const craft = stateAtUT({ sma: 700000, ecc: 0, inc: 0, lan: 0, argPe: 0, ta: 0 }, 100, MU, "Kerbin");
const period = 360 / craft.motion;
const draft = (d: Partial<Draft>): Draft => ({ ...NEW_DRAFT, ...d });

describe("maneuver draft", () => {
  it("times the burn from apsides, a delay or the target's plane", () => {
    const ctx = { now: 100, tAp: 50, tPe: 900, orbit: craft };
    expect(anchorTime("ap", NEW_DRAFT, ctx)).toBe(150);
    expect(anchorTime("pe", NEW_DRAFT, ctx)).toBe(1000);
    expect(anchorTime("t", draft({ tPlus: 30 }), ctx)).toBe(130);
    expect(anchorTime("node", draft({ anchorUT: 777 }), ctx)).toBe(777);
    expect(anchorTime("ap", NEW_DRAFT, { now: 100 })).toBeUndefined();
    // no target, no nodes
    expect(anchorTime("an", NEW_DRAFT, ctx)).toBeUndefined();
    expect(hasRelativeNodes(ctx)).toBe(false);

    // target tilted 30° with its ascending node at 90°: the craft, starting at 0°, reaches it a quarter lap on
    const target = stateAtUT({ sma: 800000, ecc: 0, inc: 30, lan: 90, argPe: 0, ta: 0 }, 100, MU, "Kerbin");
    const withTarget = { ...ctx, target };
    expect(hasRelativeNodes(withTarget)).toBe(true);
    // the craft rises through the target's plane where the target comes down through the equator
    expect((anchorTime("dn", NEW_DRAFT, withTarget)! - 100) / period).toBeCloseTo(0.25, 6);
    expect((anchorTime("an", NEW_DRAFT, withTarget)! - 100) / period).toBeCloseTo(0.75, 6);
  });

  it("counts the time buttons on from the anchor", () => {
    expect(draftUT(draft({ anchorUT: 1000, shift: -60 }))).toBe(940);
    expect(draftUT(draft({ shift: 60 }))).toBeUndefined();
  });

  it("puts the draft in place of the node it edits, or adds it", () => {
    const nodes = [
      { index: 0, ut: 200, dv: [0, 0, 10] as [number, number, number] },
      { index: 1, ut: 300, dv: [0, 0, 20] as [number, number, number] },
    ];
    expect(withDraft(nodes, draft({ anchorUT: 400 }))).toEqual({ nodes: nodes.map(({ ut, dv }) => ({ ut, dv })) }); // nothing to burn yet
    expect(withDraft(nodes, draft({ anchorUT: 400, dv: [1, 0, 0] })).nodes.map((n) => n.ut)).toEqual([200, 300, 400]);
    const edited = withDraft(nodes, draft({ editing: 0, anchorUT: 250, dv: [0, 0, 0] }));
    expect(edited.nodes.map((n) => n.ut)).toEqual([300, 250]);
    expect(edited.draft).toEqual({ ut: 250, dv: [0, 0, 0] });
  });

  it("follows the edited node when an earlier one is deleted", () => {
    const d = draft({ editing: 2 });
    expect(afterDelete(d, 0).editing).toBe(1);
    expect(afterDelete(d, 3)).toBe(d);
    expect(afterDelete(d, 2)).toEqual(NEW_DRAFT);
    expect(afterDelete(NEW_DRAFT, 0)).toBe(NEW_DRAFT);
  });

  it("steps without float noise", () => {
    let v = 0;
    for (let i = 0; i < 3; i++) v = nudge(v, 0.1);
    expect(v).toBe(0.3);
    expect(nudge(1, -0.01)).toBe(0.99);
  });

  it("loads a node for editing and starts over", () => {
    const s = new ManeuverDraft();
    s.edit(1, { ut: 500, dv: [1, 2, 3] });
    expect(s.get()).toMatchObject({ editing: 1, anchor: "node", anchorUT: 500, shift: 0, dv: [1, 2, 3] });
    s.reset();
    expect(s.get()).toEqual(NEW_DRAFT);
  });

  it("reads Telemachus's node list", () => {
    expect(parseNodes(undefined)).toEqual([]);
    expect(parseNodes([{ UT: 10, deltaV: [1, 2, 3] }, { UT: "x" }, { UT: 20, deltaV: [0, 0, 5], PeA: 1 }])).toEqual([
      { index: 0, ut: 10, dv: [1, 2, 3] },
      { index: 2, ut: 20, dv: [0, 0, 5] },
    ]);
  });
});
