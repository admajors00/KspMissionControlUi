import type { EventTrigger, TriggerSpec } from "../../../shared/ops/protocol";

/** The trigger fields as typed: text, until they make a TriggerSpec. */
export interface TriggerDraft {
  kind: TriggerSpec["kind"];
  met: string;
  from: string;
  to: string;
  event: EventTrigger["type"];
  /** Metres or a body name, for the events that need one. */
  arg: string;
}

export const NEW_TRIGGER: TriggerDraft = { kind: "now", met: "120", from: "60", to: "600", event: "orbit", arg: "10000" };

const num = (s: string) => Number(s) || 0;

export function toTrigger(d: TriggerDraft): TriggerSpec {
  switch (d.kind) {
    case "now":
      return { kind: "now" };
    case "met":
      return { kind: "met", met: num(d.met) };
    case "random":
      return { kind: "random", from: num(d.from), to: num(d.to) };
    case "event":
      return { kind: "event", event: toEvent(d) };
  }
}

function toEvent({ event, arg }: TriggerDraft): EventTrigger {
  switch (event) {
    case "altitudeBelow":
    case "altitudeAbove":
      return { type: event, meters: num(arg) };
    case "soi":
      return { type: event, body: arg.trim() || "Mun" };
    default:
      return { type: event };
  }
}
