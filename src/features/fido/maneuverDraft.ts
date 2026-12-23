/**
 * The maneuver node being drawn up in this browser: a new one, or a change to one already uplinked. It's kept in a
 * service so the 3D map can show the orbit it would make before it's sent.
 */
import { createStore } from "zustand/vanilla";
import type { OrbitState } from "../../../shared/domain/kepler";
import { defineService } from "../../app/services";
import { type BurnVector, type PlannedNode, planLegs, relativeNodes, timeToAnomaly } from "./maneuver";
import { elementsAt } from "../../../shared/domain/orbit";
import { orbitAtTime } from "./rendezvous";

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
  /** Whole orbits added (or taken off) by the orbit buttons, and the seconds they come to. */
  laps: number;
  lapTime: number;
  /** For the "t" anchor: seconds from when it was set. */
  tPlus: number;
  dv: BurnVector;
}

export const NEW_DRAFT: Draft = { editing: null, anchor: "ap", shift: 0, laps: 0, lapTime: 0, tPlus: 60, dv: [0, 0, 0] };

/**
 * How far one press of a Δv button (m/s) or a time button (s) can go. A range from 0 can't be a plain exponential:
 * it rises exponentially over `decades` tenfold steps, shifted down so the slider's start is exactly 0.
 */
export interface StepRange {
  min: number;
  max: number;
  decades?: number;
}
export const DV_RANGE: StepRange = { min: 0, max: 1000, decades: 5 };
export const TIME_RANGE: StepRange = { min: 1, max: 3600 };
/** Positions on a step slider. */
export const SLIDER_STEPS = 1000;

/** 0..1 along the slider → the step. */
function stepAt(p: number, r: StepRange): number {
  if (r.min > 0) return r.min * (r.max / r.min) ** p;
  const k = 10 ** (r.decades ?? 4);
  return (r.max * (k ** p - 1)) / (k - 1);
}

/** A step slider's value, growing exponentially along it, rounded to two significant figures. */
export function expStep(pos: number, r: StepRange): number {
  return Number(stepAt(Math.max(0, Math.min(1, pos / SLIDER_STEPS)), r).toPrecision(2));
}
/** Where on the slider a value sits. */
export function stepPosition(v: number, r: StepRange): number {
  const p = r.min > 0 ? Math.log(v / r.min) / Math.log(r.max / r.min) : Math.log10(1 + (v * (10 ** (r.decades ?? 4) - 1)) / r.max) / (r.decades ?? 4);
  return Math.round(SLIDER_STEPS * Math.max(0, Math.min(1, p)));
}

/** A step or shift in seconds: "1.5s", "45s", "13m 20s", "1h". */
export function fmtStep(s: number): string {
  if (s < 60) return `${Number(s.toPrecision(3))}s`;
  const t = Math.round(s);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return [h && `${h}h`, m && `${m}m`, sec && `${sec}s`].filter(Boolean).join(" ");
}

export const draftUT = (d: Draft) => (d.anchorUT === undefined ? undefined : d.anchorUT + d.shift + d.lapTime);

/**
 * The period of the orbit the burn sits on (after any earlier nodes, leaving out the one being edited), so a burn
 * can move a whole orbit and stay at the same point on it. Undefined on an escape.
 */
export function periodAt(orbit: OrbitState, nodes: readonly (PlannedNode & { index?: number })[], d: Draft, now: number): number | undefined {
  const ut = draftUT(d);
  if (ut === undefined) return undefined;
  const others = nodes.filter((n, i) => (n.index ?? i) !== d.editing && n.ut < ut);
  const o = orbitAtTime(orbit, planLegs(orbit, others, now), ut);
  return o.ecc < 1 && o.motion > 0 ? 360 / o.motion : undefined;
}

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

/** Round to a ten-thousandth, so steps don't pile up float noise (the smallest steps are about that). */
export const nudge = (v: number, by: number) => Math.round((v + by) * 1e4) / 1e4;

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
    this.store.setState({ ...NEW_DRAFT, editing: index, anchor: "node", anchorUT: node.ut, dv: [...node.dv] }, true);
  }
}

export const maneuverDraft = defineService(() => new ManeuverDraft());
