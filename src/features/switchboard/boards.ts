import { ELECTRIC_CHARGE, LIFE_SUPPORT, PROPELLANTS } from "../../../shared/domain/resources";
import type { SwitchboardKind } from "../../../shared/ops/roles";
import type { PartInfo } from "../../../shared/parts/types";

interface Board {
  /** Resources this board's parts hold. */
  resources: string[];
  hint: string;
  /** Does this part belong on the board, resources aside? */
  has: (p: PartInfo) => boolean;
}

const holds = (p: PartInfo, resources: string[]) => p.resources.some((r) => resources.includes(r.name) && r.max > 0);
/** Kerbalism processes that only use power (no life-support resources on the part). */
export const isPowerProcess = (p: PartInfo) => !p.resources.some((r) => LIFE_SUPPORT.includes(r.name));

/** What's on each switchboard. */
export const BOARD: Record<SwitchboardKind, Board> = {
  power: {
    resources: [ELECTRIC_CHARGE],
    hint: "Flow off isolates a bank from the bus. Watch the rate: charge falling faster than the loads explain is a symptom.",
    has: (p) => !!p.solar || !!p.converters?.length || !!p.wheel || !!p.light || !!p.radiator || (!!p.processes?.length && isPowerProcess(p)),
  },
  propellant: {
    resources: PROPELLANTS,
    hint: "Flow off locks a tank. Transfers move propellant between tanks; crossfeed links stages.",
    has: (p) => !!p.engine || !!p.crossfeed,
  },
  comms: {
    resources: [],
    hint: "Antennas: extend or retract. Signal strength comes from KSP's CommNet.",
    has: (p) => !!p.antenna,
  },
  life: {
    resources: LIFE_SUPPORT,
    hint: "Kerbalism resources and processes. Rising CO₂ or falling O₂ faster than the crew explains is a symptom.",
    has: (p) => !!p.processes?.length,
  },
};

export const isOnBoard = (kind: SwitchboardKind, p: PartInfo): boolean => holds(p, BOARD[kind].resources) || BOARD[kind].has(p);

export const fmtAmount = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(2)}k` : Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1));
export const fmtRate = (v: number | undefined) => (v === undefined ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v) < 0.1 ? Math.abs(v).toFixed(3) : Math.abs(v).toFixed(2)}/s`);
