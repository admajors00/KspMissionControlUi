import { describe, expect, it } from "vitest";
import { DEFAULT_ROLES, OBSERVER, SINGLE_PLAYER, canLead, canSeeTab, canWorkBoard, roleIdFrom, sanitizeRoles } from "./roles";

const R = DEFAULT_ROLES;
const roster = (...roles: string[]) => roles.map((role) => ({ role }));

describe("roles", () => {
  it("lead: a lead role, else any voting role when no lead role is present", () => {
    expect(canLead(R, "FLIGHT", roster("FLIGHT", "EECOM"))).toBe(true);
    expect(canLead(R, "EECOM", roster("FLIGHT", "EECOM"))).toBe(false);
    expect(canLead(R, "EECOM", roster("EECOM"))).toBe(true);
    expect(canLead(R, OBSERVER, roster(OBSERVER))).toBe(false);
    expect(canLead(R, "SIMSUP", roster("SIMSUP"))).toBe(false);
  });

  it("boards: the holder; with no holder present any commanding non-SimSup role; everyone with no hub", () => {
    expect(canWorkBoard(R, "power", "EECOM", roster("EECOM", "FLIGHT"))).toBe(true);
    expect(canWorkBoard(R, "power", "FLIGHT", roster("EECOM", "FLIGHT"))).toBe(false);
    expect(canWorkBoard(R, "power", "FLIGHT", roster("FLIGHT"))).toBe(true);
    expect(canWorkBoard(R, "power", "SIMSUP", roster("SIMSUP"))).toBe(false);
    expect(canWorkBoard(R, "power", OBSERVER, roster(OBSERVER))).toBe(false);
    expect(canWorkBoard(R, "power", undefined, undefined)).toBe(true);
  });

  it("renamed and new roles keep working by id", () => {
    const roles = R.map((r) => (r.id === "EECOM" ? { ...r, name: "POWER" } : r));
    roles.push({ id: "PWR-2", name: "POWER 2", description: "", perms: { command: true, lead: false, vote: true, simsup: false, hidden: false, boards: ["power"], allTabs: false } });
    expect(canWorkBoard(roles, "power", "PWR-2", roster("EECOM", "PWR-2"))).toBe(true);
    expect(roleIdFrom("Power 2", ["POWER-2"])).toBe("POWER-2-2");
  });

  it("sanitizes: unknown boards dropped, duplicate ids dropped, OBSERVER always present", () => {
    const out = sanitizeRoles([
      { id: "A", name: "a", perms: { boards: ["power", "warp-drive"], lead: true } },
      { id: "A", name: "dup" },
      { name: "no id" },
    ]);
    expect(out.map((r) => r.id)).toEqual(["A", OBSERVER]);
    expect(out[0].perms).toMatchObject({ boards: ["power"], lead: true, command: true, vote: true, simsup: false });
    expect(out[1].perms.command).toBe(false);
    expect(sanitizeRoles("nope")).toHaveLength(DEFAULT_ROLES.length);
  });

  it("tabs: open tabs for everyone, restricted ones for their roles and for allTabs roles", () => {
    expect(canSeeTab(R, undefined, undefined)).toBe(true);
    expect(canSeeTab(R, undefined, ["SIMSUP"])).toBe(false);
    expect(canSeeTab(R, "SIMSUP", ["SIMSUP"])).toBe(true);
    expect(canSeeTab(R, "FLIGHT", ["SIMSUP"])).toBe(false);
    expect(canSeeTab(R, SINGLE_PLAYER, ["SIMSUP"])).toBe(true);
  });

  it("single player holds every permission and switchboard", () => {
    const sp = DEFAULT_ROLES.find((r) => r.id === SINGLE_PLAYER)!;
    expect(sp.perms).toMatchObject({ command: true, lead: true, vote: true, simsup: true, allTabs: true });
    for (const kind of ["power", "propellant", "comms", "life"] as const) expect(canWorkBoard(R, kind, SINGLE_PLAYER, roster(SINGLE_PLAYER, "EECOM", "INCO"))).toBe(true);
    expect(sanitizeRoles([{ id: "X", perms: {} }])[0].perms.allTabs).toBe(false);
  });
});
