/**
 * Command vocabulary → kRPC. Each app command (a Telemachus action string such as `f.setThrottle[0.5]`)
 * maps to a handler that calls kRPC on the selected craft. Like the telemetry map, it is extended by
 * registering entries, not by editing KrpcLink.
 */
import { SpaceCenter } from "@krpc-org/krpc";
import { CMD } from "../../api/keys";
import type { TelemetryValue } from "../../api/protocol";
import type { CraftHandles, GlobalHandles } from "./handles";
import type { Scope } from "./telemetryMap";

export interface CommandEntry {
  scope: Scope;
  /** kRPC only allows this on KSP's active craft. */
  activeOnly?: boolean;
  run(args: string[], craft: CraftHandles, global: GlobalHandles): Promise<TelemetryValue | void>;
}

/** Split `f.setThrottle[0.5]` into its key and arguments. */
export function parseAction(command: string): { key: string; args: string[] } {
  const i = command.indexOf("[");
  if (i < 0 || !command.endsWith("]")) return { key: command, args: [] };
  const inner = command.slice(i + 1, -1);
  return { key: command.slice(0, i), args: inner === "" ? [] : inner.split(",").map((a) => a.trim()) };
}

export class CommandRegistry {
  private readonly exact = new Map<string, CommandEntry>();
  private readonly patterns: { re: RegExp; make: (m: RegExpMatchArray) => CommandEntry }[] = [];

  register(key: string, entry: CommandEntry): this {
    this.exact.set(key, entry);
    return this;
  }
  registerPattern(re: RegExp, make: (m: RegExpMatchArray) => CommandEntry): this {
    this.patterns.push({ re, make });
    return this;
  }
  resolve(command: string): { entry: CommandEntry; args: string[] } | undefined {
    const { key, args } = parseAction(command);
    const e = this.exact.get(key);
    if (e) return { entry: e, args };
    for (const p of this.patterns) {
      const m = key.match(p.re);
      if (m) return { entry: p.make(m), args };
    }
    return undefined;
  }
}

const num = (s: string | undefined, fallback = 0) => {
  const n = Number(s);
  return Number.isFinite(n) ? n : fallback;
};
const clamp = (v: number) => Math.max(-1, Math.min(1, v));
const bool = (s: string) => s === "1" || s.toLowerCase() === "true" || s.toLowerCase() === "on";

/** `f.sas` toggles; `f.sas[true]` sets — Telemachus's semantics. */
const toggle = (get: (c: CraftHandles) => Promise<boolean>, set: (c: CraftHandles, v: boolean) => Promise<void>): CommandEntry => ({
  scope: "craft",
  async run(args, c) {
    await set(c, args.length ? bool(args[0]) : !(await get(c)));
    return 0;
  },
});

/** Telemachus / KSP autopilot mode names → kRPC SASMode values. */
const SAS_TO_KRPC: Record<string, keyof typeof SpaceCenter.SASMode> = {
  StabilityAssist: "stabilityAssist",
  Maneuver: "maneuver",
  Prograde: "prograde",
  Retrograde: "retrograde",
  Normal: "normal",
  Antinormal: "antiNormal",
  RadialOut: "radial",
  RadialIn: "antiRadial",
  Target: "target",
  AntiTarget: "antiTarget",
};

/**
 * Translation: Telemachus/KSP FlightCtrlState signs are X +left, Y +up, Z +backward; kRPC's control inputs
 * are right +right, up +up, forward +forward.
 */
async function setTranslation(c: CraftHandles, x: number, y: number, z: number) {
  await Promise.all([c.control.setRight(clamp(-x)), c.control.setUp(clamp(y)), c.control.setForward(clamp(-z))]);
}

export function defaultCommands(): CommandRegistry {
  const r = new CommandRegistry();
  r.register(CMD.stage, {
    scope: "craft",
    activeOnly: true,
    async run(_a, c) {
      await c.control.activateNextStage();
      return 0;
    },
  })
    .register(CMD.abort, { scope: "craft", run: async (_a, c) => (await c.control.setAbort(true), 0) })
    .register(CMD.setThrottle, { scope: "craft", run: async (a, c) => (await c.control.setThrottle(Math.max(0, Math.min(1, num(a[0])))), 0) })
    .register(CMD.throttleZero, { scope: "craft", run: async (_a, c) => (await c.control.setThrottle(0), 0) })
    .register(CMD.throttleFull, { scope: "craft", run: async (_a, c) => (await c.control.setThrottle(1), 0) })
    .register(CMD.sas, toggle((c) => c.control.getSAS(), (c, v) => c.control.setSAS(v)))
    .register(CMD.rcs, toggle((c) => c.control.getRCS(), (c, v) => c.control.setRCS(v)))
    .register(CMD.gear, toggle((c) => c.control.getGear(), (c, v) => c.control.setGear(v)))
    .register(CMD.brake, toggle((c) => c.control.getBrakes(), (c, v) => c.control.setBrakes(v)))
    .register(CMD.light, toggle((c) => c.control.getLights(), (c, v) => c.control.setLights(v)))
    .register(CMD.precision, { ...toggle((c) => c.control.getPrecisionMode(), (c, v) => c.control.setPrecisionMode(v)), activeOnly: true })
    .register(CMD.setSASMode, {
      scope: "craft",
      async run(a, c) {
        const name = SAS_TO_KRPC[a[0] ?? ""];
        if (!name) throw new Error(`Unknown SAS mode ${a[0]}`);
        await c.control.setSASMode(SpaceCenter.SASMode[name]);
        return 0;
      },
    })
    .registerPattern(/^f\.ag(\d)$/, (m) => {
      const n = Number(m[1]);
      return {
        scope: "craft",
        async run(a, c) {
          if (a.length) await c.control.setActionGroup(n, bool(a[0]));
          else await c.control.toggleActionGroup(n);
          return 0;
        },
      };
    });

  // Fly-by-wire. kRPC applies its inputs only while they're non-zero and zeroes them when the client
  // disconnects, so v.setFbW has nothing to switch.
  r.register(CMD.setFbW, { scope: "craft", run: async () => 0 })
    .register(CMD.setAttitude, {
      scope: "craft",
      async run(a, c) {
        await Promise.all([c.control.setPitch(clamp(num(a[0]))), c.control.setYaw(clamp(num(a[1]))), c.control.setRoll(clamp(num(a[2])))]);
        return 0;
      },
    })
    .register(CMD.setWheelThrottle, { scope: "craft", run: async (a, c) => (await c.control.setWheelThrottle(clamp(num(a[0]))), 0) })
    .register(CMD.setWheelSteer, { scope: "craft", run: async (a, c) => (await c.control.setWheelSteering(clamp(num(a[0]))), 0) })
    .register(CMD.setWheel, {
      scope: "craft",
      run: async (a, c) => (await Promise.all([c.control.setWheelThrottle(clamp(num(a[0]))), c.control.setWheelSteering(clamp(num(a[1])))]), 0),
    })
    .register(CMD.setTranslation, { scope: "craft", run: async (a, c) => (await setTranslation(c, num(a[0]), num(a[1]), num(a[2])), 0) })
    .register(CMD.setPYRXYZ, {
      scope: "craft",
      async run(a, c) {
        await Promise.all([
          c.control.setPitch(clamp(num(a[0]))),
          c.control.setYaw(clamp(num(a[1]))),
          c.control.setRoll(clamp(num(a[2]))),
          setTranslation(c, num(a[3]), num(a[4]), num(a[5])),
        ]);
        return 0;
      },
    });

  // Game-wide
  const globalCmd = (run: (a: string[], g: GlobalHandles) => Promise<unknown>): CommandEntry => ({
    scope: "global",
    run: async (a, _c, g) => (await run(a, g), 0),
  });
  r.register(CMD.timeWarp, globalCmd((a, g) => g.spaceCenter.setRailsWarpFactor(Math.max(0, Math.round(num(a[0]))))))
    .register(CMD.pause, globalCmd((_a, g) => g.krpc.setPaused(true)))
    .register(CMD.unpause, globalCmd((_a, g) => g.krpc.setPaused(false)))
    .register(CMD.quickSave, globalCmd((_a, g) => g.spaceCenter.quicksave()))
    .register(CMD.quickLoad, globalCmd((_a, g) => g.spaceCenter.quickload()));
  return r;
}
