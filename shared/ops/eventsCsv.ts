import type { MissionEvent } from "./protocol";

const COLUMNS = "time,met,kind,role,name,craft,fault,visibility,text";
const quote = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;

/** The mission log as CSV, for a debrief in a spreadsheet. */
export function eventsCsv(events: readonly MissionEvent[]): string {
  const rows = events.map((e) => [new Date(e.at).toISOString(), e.met, e.kind, e.role, e.name, e.craft, e.faultId, e.secret ? "secret" : "", e.text].map(quote).join(","));
  return [COLUMNS, ...rows].join("\n");
}
