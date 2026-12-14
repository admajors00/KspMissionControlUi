import { holdScenario } from "./common";

/** Attitude, comms, thermal and Kerbalism life-support failures: all "broken part" holds. */

export const wheelFailure = holdScenario({
  info: {
    id: "wheel-failure",
    title: "Reaction wheel failure",
    system: "attitude",
    roles: ["GUIDO", "EECOM"],
    summary: "A reaction wheel stops and won't spin up again.",
    symptoms: "Attitude responds slowly or drifts; SAS can't hold; less torque than expected.",
    fixes: "Steer with RCS (EECOM and BOOSTER budget the monoprop), use other wheels, reschedule burns.",
  },
  filter: (p) => !!p.wheel,
  failed: (p) => p.wheel?.active === false,
  fail: (p) => ({ op: "wheel", part: p.id, active: false }),
  undoText: "Team tried to restart the wheel in",
});

export const antennaFailure = holdScenario({
  info: {
    id: "antenna-failure",
    title: "Antenna failure",
    system: "comms",
    roles: ["INCO"],
    summary: "A deployable antenna retracts and won't extend.",
    symptoms: "Signal strength drops or the link is lost; data backs up.",
    fixes: "Switch to another antenna, accept a weaker link, schedule transmissions, relay through another craft.",
  },
  filter: (p) => !!p.antenna?.deployable,
  failed: (p) => p.antenna?.deployed === false,
  fail: (p) => ({ op: "antenna", part: p.id, deployed: false }),
  undoText: "Team tried to extend",
});

export const radiatorJam = holdScenario({
  info: {
    id: "radiator-jam",
    title: "Radiator jammed",
    system: "thermal",
    roles: ["EECOM"],
    summary: "A deployable radiator retracts and won't extend.",
    symptoms: "Temperatures climb on the parts it cooled (drills, ISRU, reactors).",
    fixes: "Cut the heat-making loads, change attitude for shade, use other radiators.",
  },
  filter: (p) => !!p.radiator?.deployable,
  failed: (p) => p.radiator?.deployed === false,
  fail: (p) => ({ op: "radiator", part: p.id, deployed: false }),
  undoText: "Team tried to extend",
});

/** Kerbalism process controllers (scrubbers, water recyclers, fuel cells…). */
export const processFailure = holdScenario({
  info: {
    id: "process-failure",
    title: "Life-support process failure",
    system: "life",
    roles: ["EECOM", "SURGEON"],
    summary: "A Kerbalism process (CO₂ scrubber, water recycler, …) stops and won't restart.",
    symptoms: "CO₂ (or waste) climbs and oxygen (or water) falls faster than planned; the process draws no power.",
    fixes: "Run a spare process, cut the crew's time aloft, plan an early return; SURGEON watches the crew.",
    requires: "Kerbalism",
  },
  filter: (p) => !!p.processes?.length,
  failed: (p) => !p.processes?.some((x) => x.running),
  fail: (p) => ({ op: "process", part: p.id, name: p.processes?.find((x) => x.running)?.name ?? p.processes?.[0]?.name ?? "", running: false }),
  undoText: "Team tried to restart the process in",
});
