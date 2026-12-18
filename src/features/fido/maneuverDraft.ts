/**
 * The maneuver node being drawn up in this browser: a new one, or a change to one already uplinked. It's kept in a
 * service so the 3D map can show the orbit it would make before it's sent.
 */
import { createStore } from "zustand/vanilla";
import type { OrbitState } from "../../../shared/domain/kepler";
import { defineService } from "../../app/services";
import { type BurnVector, type PlannedNode, relativeNodes, timeToAnomaly } from "./maneuver";
import { elementsAt } from "./orbit3d";

/** What the burn time is counted from. */
export type Anchor = "ap" | "pe" | "an" | "dn" | "t" | "node";

export interface Draft {
  /** The uplinked node being changed (its index in KSP's list), or null for a new one. */
  editing: number | null;
  anchor: Anchor;
  /** When the anchor falls (UT), fixed when it's chosen; undefined until it can be worked out. */
  anchorUT?: number;
  /** Seconds added to the anchor by the time buttons. */
  shift: number;
  /** For the "t" anchor: seconds from when it was set. */
  tPlus: number;
  dv: BurnVector;
}

export const NEW_DRAFT: Draft = { editing: null, anchor: "ap", shift: 0, tPlus: 60, dv: [0, 0, 0] };

/** Steps for one press of a Δv button (m/s), and of a time button (s). */
export const DV_STEPS = [0.01, 0.1, 0.5, 1, 5, 10, 50, 100];
export const TIME_STEPS = [1, 5, 10, 30, 60, 300, 600, 3600];

export const draftUT = (d: Draft) => (d.anchorUT === undefined ? undefined : d.anchorUT + d.shift);

export interface AnchorContext {
  now: number;
  tAp?: number;
  tPe?: number;
  orbit?: OrbitState;
  /** The target's orbit, round the same body. */
  target?: OrbitState;
}

/** When an anchor next falls (UT), if it can be told. */
export function anchorTime(anchor: Anchor, d: Pick<Draft, "tPlus" | "anchorUT">, c: AnchorContext): number | undefined {
  const ahead = (dt: number | undefined) => (dt === undefined || !Number.isFinite(dt) ? undefined : c.now + dt);
  switch (anchor) {
    case "ap": return ahead(c.tAp);
    case "pe": return ahead(c.tPe);
    case "t": return ahead(d.tPlus);
    case "node": return d.anchorUT;
    case "an":
    case "dn": {
      if (!c.orbit || !c.target) return undefined;
      const nodes = relativeNodes(elementsAt(c.orbit, c.now), elementsAt(c.target, c.now));
      return nodes && ahead(timeToAnomaly(c.orbit, c.now, nodes[anchor]));
    }
  }
}

/** Is there a target plane to cross? (AN and DN are offered then.) */
export function hasRelativeNodes(c: AnchorContext): boolean {
  return !!c.orbit && !!c.target && c.orbit.ecc < 1 && !!relativeNodes(elementsAt(c.orbit, c.now), elementsAt(c.target, c.now));
}

/** The nodes as they'll be once the draft is sent: in place of the one it changes, or added. */
export function withDraft(nodes: readonly (PlannedNode & { index?: number })[], d: Draft): { nodes: PlannedNode[]; draft?: PlannedNode } {
  const ut = draftUT(d);
  const empty = d.dv.every((x) => x === 0);
  if (ut === undefined || (d.editing === null && empty)) return { nodes: nodes.map(({ ut, dv }) => ({ ut, dv })) };
  const draft = { ut, dv: d.dv };
  const kept = d.editing === null ? nodes : nodes.filter((n, i) => (n.index ?? i) !== d.editing);
  return { nodes: [...kept.map(({ ut, dv }) => ({ ut, dv })), draft], draft };
}

/** The draft after a node is deleted from KSP's list: indices after it move down. */
export function afterDelete(d: Draft, index: number): Draft {
  if (d.editing === null || d.editing < index) return d;
  return d.editing === index ? NEW_DRAFT : { ...d, editing: d.editing - 1 };
}

/** Round to a hundredth, so steps don't pile up float noise. */
export const nudge = (v: number, by: number) => Math.round((v + by) * 100) / 100;

export class ManeuverDraft {
  readonly store = createStore<Draft>(() => NEW_DRAFT);
  get(): Draft {
    return this.store.getState();
  }
  set(change: Partial<Draft>): void {
    this.store.setState(change);
  }
  reset(): void {
    this.store.setState(NEW_DRAFT, true);
  }
  /** Start changing an uplinked node. */
  edit(index: number, node: PlannedNode): void {
    this.store.setState({ editing: index, anchor: "node", anchorUT: node.ut, shift: 0, tPlus: NEW_DRAFT.tPlus, dv: [...node.dv] }, true);
  }
}

export const maneuverDraft = defineService(() => new ManeuverDraft());
