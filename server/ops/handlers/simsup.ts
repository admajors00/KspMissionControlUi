import { type HandlerTable, simsup as guard } from "./types";

/** SimSup's fault engine. */
export const simsupHandlers: HandlerTable<"sim.connect" | "sim.arm" | "sim.cancel" | "sim.clear" | "sim.cascade" | "sim.publish" | "sim.parts"> = {
  "sim.connect": {
    guard,
    handle: ({ connection }, _from, m) => connection.connect(String(m.address || "localhost"), Number(m.port) || 50001),
  },
  "sim.arm": {
    guard,
    handle({ engine }, _from, m) {
      engine.arm(m.spec);
      void engine.tick();
    },
  },
  "sim.cancel": { guard, handle: ({ engine }, _from, m) => engine.cancel(m.faultId) },
  "sim.clear": { guard, handle: ({ engine }, _from, m) => engine.clear(m.faultId) },
  "sim.cascade": { guard, handle: ({ engine }, _from, m) => engine.setCascade(!!m.on) },
  "sim.publish": {
    guard,
    handle({ mission }, { me }, m) {
      mission.debriefPublished = !!m.on;
      mission.event({ kind: "system", role: me.role, text: m.on ? "DEBRIEF PUBLISHED: fault timeline visible to all" : "Debrief hidden again" });
    },
  },
  "sim.parts": {
    guard,
    async handle({ connection, scenarios }, from, m) {
      if (!connection.game) return from.reply({ t: "error", text: "fault engine not connected to kRPC" });
      const parts = await connection.game.parts(m.craftId);
      const candidates = Object.fromEntries(scenarios.list().map((s) => [s.info.id, s.candidates(parts, "part").map((p) => p.id)]));
      from.reply({ t: "sim.parts", craftId: m.craftId, parts, candidates });
    },
  },
};
