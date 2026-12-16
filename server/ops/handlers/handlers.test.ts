import { describe, expect, it, vi } from "vitest";
import type { ClientMsg, ServerMsg } from "../../../shared/ops/protocol";
import { DEFAULT_ROLES } from "../../../shared/ops/roles";
import { Mission } from "../mission";
import { dispatch } from "./index";
import type { HubContext } from "./types";

const roleWhere = (f: (r: (typeof DEFAULT_ROLES)[number]) => boolean) => DEFAULT_ROLES.find(f)!.id;
const LEAD = roleWhere((r) => r.perms.lead);
const SIMSUP = roleWhere((r) => r.perms.simsup);
const PLAIN = roleWhere((r) => !r.perms.lead && !r.perms.simsup);

function setup() {
  const mission = new Mission(() => 0, DEFAULT_ROLES);
  const engine = { cancel: vi.fn(), noteReport: vi.fn() };
  const saveRoles = vi.fn();
  const ctx = { mission, engine, connection: { game: null }, scenarios: { list: () => [] }, saveRoles } as unknown as HubContext;
  const send = async (id: string, msg: unknown, local = false) => {
    const replies: ServerMsg[] = [];
    await dispatch(ctx, { id, local, me: mission.roster.get(id), reply: (m) => replies.push(m) }, msg as ClientMsg);
    return replies.map((m) => (m.t === "error" ? m.text : m.t));
  };
  return { mission, engine, saveRoles, send };
}

describe("ops message handlers", () => {
  it("want a place on the roster first, except for joining", async () => {
    const { mission, send } = setup();
    expect(await send("a", { t: "report", text: "hi" })).toEqual(["join first"]);
    expect(await send("a", { t: "join", name: "Val", role: PLAIN })).toEqual([]);
    expect(mission.roster.get("a")?.name).toBe("Val");
    expect(await send("a", { t: "report", text: "hi" })).toEqual([]);
  });

  it("keep polls to leads and faults to SimSup", async () => {
    const { mission, engine, send } = setup();
    await send("p", { t: "join", name: "P", role: PLAIN });
    await send("l", { t: "join", name: "L", role: LEAD });
    await send("s", { t: "join", name: "S", role: SIMSUP });
    expect(await send("p", { t: "poll.open", question: "GO?" })).toEqual(["only a lead role (FLIGHT) can call a poll"]);
    expect(await send("l", { t: "poll.open", question: "GO?" })).toEqual([]);
    expect(await send("p", { t: "sim.cancel", faultId: "f" })).toEqual(["SimSup only"]);
    expect(engine.cancel).not.toHaveBeenCalled();
    expect(await send("s", { t: "sim.cancel", faultId: "f" })).toEqual([]);
    expect(engine.cancel).toHaveBeenCalledWith("f");
    // refused without a word
    expect(await send("p", { t: "difficulty", value: "hard" })).toEqual([]);
    expect(mission.difficulty).toBe("easy");
    await send("s", { t: "difficulty", value: "hard" });
    expect(mission.difficulty).toBe("hard");
  });

  it("take role edits only from the game PC, joined or not", async () => {
    const { saveRoles, send } = setup();
    expect(await send("a", { t: "roles.set", roles: DEFAULT_ROLES })).toEqual(["roles can only be edited on the game PC"]);
    expect(saveRoles).not.toHaveBeenCalled();
    expect(await send("a", { t: "roles.set", roles: DEFAULT_ROLES }, true)).toEqual([]);
    expect(saveRoles).toHaveBeenCalledOnce();
  });

  it("ignore unknown messages, even ones named like object members", async () => {
    const { send } = setup();
    await send("a", { t: "join", name: "Val", role: PLAIN });
    expect(await send("a", { t: "nope" })).toEqual([]);
    expect(await send("a", { t: "constructor" })).toEqual([]);
  });
});
