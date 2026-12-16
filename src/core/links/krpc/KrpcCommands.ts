import type { CommandResult } from "../types";
import type { CommandRegistry } from "./commandMap";
import type { CraftHandles, GlobalHandles } from "./handles";
import type { KrpcSession } from "../../../../shared/krpc/session";

export interface CommandContext {
  session(): KrpcSession | null;
  craft(): CraftHandles | null;
  followsActive(): boolean;
}

export const ONLY_ACTIVE = "ONLY THE ACTIVE CRAFT — MAKE IT ACTIVE FIRST";

/** Runs app commands through kRPC on the followed craft, using the registry for the mapping. */
export class KrpcCommands {
  constructor(
    private readonly registry: CommandRegistry,
    private readonly ctx: CommandContext,
  ) {}

  provides(command: string): boolean {
    return this.registry.resolve(command) !== undefined;
  }
  isActiveOnly(command: string): boolean {
    return this.registry.resolve(command)?.entry.activeOnly === true;
  }

  async run(command: string): Promise<CommandResult> {
    const found = this.registry.resolve(command);
    if (!found) return { command, value: undefined, error: "UNSUPPORTED BY KRPC" };
    const session = this.ctx.session();
    if (!session) return { command, value: undefined, error: "KRPC LINK DOWN" };
    const craft = this.ctx.craft();
    if (found.entry.scope === "craft" && !craft) return { command, value: undefined, error: "NO CRAFT SELECTED" };
    if (found.entry.activeOnly && !this.ctx.followsActive()) return { command, value: undefined, error: ONLY_ACTIVE };
    const global: GlobalHandles = { spaceCenter: session.spaceCenter, krpc: session.krpc };
    try {
      // Game-wide commands get no craft; the registry's craft-scoped handlers always get one.
      const value = await found.entry.run(found.args, craft as CraftHandles, global);
      return { command, value: value ?? 0 };
    } catch (e) {
      return { command, value: undefined, error: String((e as Error).message ?? e).toUpperCase().slice(0, 80) };
    }
  }
}
