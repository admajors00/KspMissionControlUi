import { SIGNAL_TEXT, type TelemetryValue } from "../api/protocol";
import type { TargetInfo } from "../links/types";
import type { CommandGate } from "./CommandGate";
import type { CommandLog } from "./CommandLog";
import type { GameSession } from "./GameSession";

export type Outcome = { ok: true; detail: string } | { ok: false; detail: string };

/**
 * What a link's answer means. f.* and mj.* actions answer with a p.paused-style status code (0 = OK); other actions
 * answer false/null, which counts as acknowledged.
 */
export function interpretResult(command: string, value: TelemetryValue | undefined): Outcome {
  const code = typeof value === "number" && /^(f|mj)\./.test(command) ? value : 0;
  if (code === 0) return { ok: true, detail: value === undefined ? "SENT" : `RET ${JSON.stringify(value)}` };
  if (command.startsWith("mj.") && code === 5) return { ok: false, detail: "MECHJEB NOT INSTALLED" };
  return { ok: false, detail: SIGNAL_TEXT[code] ?? `CODE ${code}` };
}

/** Commands to the game: the role must be allowed to command, and everything goes in the log with its answer. */
export class CommandService {
  constructor(
    private readonly session: GameSession,
    private readonly gate: CommandGate,
    private readonly log: CommandLog,
  ) {}

  /** Uplink a command. Resolves to whether the game took it. */
  readonly send = (command: string): Promise<boolean> =>
    this.logged(command, async () => {
      const r = await this.session.run(command);
      return r.error ? { ok: false, detail: r.error } : interpretResult(command, r.value);
    });

  /** Set KSP's target. */
  setTarget(t: TargetInfo): Promise<boolean> {
    return this.logged(`TARGET ${t.name}`, async () => {
      const targets = this.session.targets();
      if (!targets) return { ok: false, detail: "NO LINK" };
      await targets.setTarget(t.id);
      return { ok: true, detail: "SET" };
    });
  }

  private async logged(text: string, act: () => Promise<Outcome>): Promise<boolean> {
    const id = this.log.add("up", text, { status: "pending" });
    const refusal = this.gate.refusal();
    const r: Outcome = refusal ? { ok: false, detail: refusal } : await act().catch((e) => ({ ok: false, detail: String((e as Error).message ?? e).toUpperCase() }));
    this.log.patch(id, { status: r.ok ? "ack" : "nak", detail: r.detail });
    return r.ok;
  }
}
