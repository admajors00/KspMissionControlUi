import { describe, expect, it } from "vitest";
import { Mission } from "./mission";

describe("mission state", () => {
  it("lets FLIGHT lead, or anyone when nobody is on FLIGHT", () => {
    const m = new Mission(() => 1);
    m.join("a", "Gene", "EECOM");
    expect(m.canLead("a")).toBe(true);
    m.join("b", "Kim", "FLIGHT");
    expect(m.canLead("a")).toBe(false);
    expect(m.canLead("b")).toBe(true);
  });

  it("collects poll answers by console and logs the verdict", () => {
    const m = new Mission(() => 5);
    m.join("f", "Kim", "FLIGHT");
    m.join("e", "Gene", "EECOM");
    m.join("s", "Sly", "SIMSUP");
    const p = m.openPoll("f", "GO for orbit raise?");
    m.answer("e", p.id, "NO-GO");
    m.answer("s", p.id, "GO"); // SimSup doesn't vote
    expect(Object.keys(m.poll!.answers)).toEqual(["EECOM"]);
    m.closePoll("f");
    expect(m.poll).toBeNull();
    expect(m.events.at(-1)!.text).toMatch(/NO-GO \(1\)/);
  });

  it("hides secret (fault) events until the debrief is published", () => {
    const m = new Mission();
    m.event({ kind: "fault", text: "STARTED Battery short", secret: true });
    m.event({ kind: "report", text: "EC falling", role: "EECOM" });
    expect(m.visibleEvents(false).map((e) => e.text)).toEqual(["EC falling"]);
    expect(m.visibleEvents(true)).toHaveLength(2); // SimSup
    expect(m.visibleEvents(true, m.events[0].id).map((e) => e.text)).toEqual(["EC falling"]); // only what's new
    m.debriefPublished = true;
    expect(m.visibleEvents(false)).toHaveLength(2);
  });

  it("keeps flight rules tidy", () => {
    const m = new Mission();
    m.join("f", "Kim", "FLIGHT");
    m.setRules("f", ["  Rule one ", "", "Rule two"]);
    expect(m.rules).toEqual(["Rule one", "Rule two"]);
  });

  it("follows an edited role table: renamed roles, new lead, deleted roles fall back to OBSERVER", async () => {
    const { DEFAULT_ROLES } = await import("../../shared/ops/roles");
    const m = new Mission(() => 1000);
    m.join("a", "Gene", "FLIGHT");
    m.join("b", "Sy", "EECOM");
    expect(m.canLead("b")).toBe(false);
    const roles = DEFAULT_ROLES.filter((r) => r.id !== "FLIGHT").map((r) => (r.id === "EECOM" ? { ...r, name: "POWER", perms: { ...r.perms, lead: true } } : r));
    m.setRoles(roles, "Gene");
    expect(m.roster.get("a")!.role).toBe("OBSERVER");
    expect(m.canLead("b")).toBe(true);
    expect(m.events.at(-1)!.text).toMatch(/Roles and permissions updated by Gene/);
    expect(m.publicState().roles.find((r) => r.id === "EECOM")!.name).toBe("POWER");
    m.join("c", "Kim", "NOT-A-ROLE");
    expect(m.roster.get("c")!.role).toBe("OBSERVER");
  });
});
