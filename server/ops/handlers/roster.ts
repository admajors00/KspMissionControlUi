import { type HandlerTable, gamePc, isRole } from "./types";

/** Who is on console, and the role table. */
export const rosterHandlers: HandlerTable<"join" | "role" | "roles.set"> = {
  join: {
    anyone: true,
    handle({ mission }, from, m) {
      if (isRole(m.role)) mission.join(from.id, String(m.name ?? ""), m.role);
    },
  },
  role: {
    handle({ mission }, from, m) {
      if (isRole(m.role)) mission.setRole(from.id, m.role);
    },
  },
  "roles.set": {
    anyone: true,
    guard: gamePc("roles can only be edited on the game PC"),
    handle({ mission, saveRoles }, from, m) {
      mission.setRoles(m.roles, from.me?.name);
      try {
        saveRoles(mission.roles);
      } catch (e) {
        from.reply({ t: "error", text: `roles applied, but not saved to the config file: ${(e as Error).message}` });
      }
    },
  },
};
