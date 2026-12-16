import type { ScenarioInfo } from "../../../shared/ops/protocol";
import type { PartCommand, PartInfo } from "../../../shared/parts/types";
import { partLabel } from "../../../shared/parts/types";
import type { FaultContext, Scenario, ScenarioTick } from "../types";

/** The part a scenario's "part" parameter points at, by id (or by tag/title, for scripted setups). */
export async function targetPart(ctx: FaultContext, key = "part"): Promise<PartInfo> {
  const want = String(ctx.params[key] ?? "");
  const parts = await ctx.parts();
  const p = parts.find((x) => x.id === want) ?? parts.find((x) => x.tag === want) ?? parts.find((x) => x.label === want) ?? parts.find((x) => x.title === want);
  if (!p) throw new Error("target part is gone (staged, docked or the craft changed)");
  return p;
}

/** A drain valve mounted on `part` that can drain `resource`. */
export function valveFor(parts: PartInfo[], part: PartInfo, resource: string): PartInfo | undefined {
  return parts.find((v) => v.parentId === part.id && v.drain?.resources.includes(resource));
}

/**
 * A "broken part" fault: put the part into its failed state and keep it there (re-applied every tick, so the
 * team can't just switch it back). The team works around it. SimSup clears it ("repaired") to stop holding.
 */
export function holdScenario(def: {
  info: Omit<ScenarioInfo, "params"> & { params?: ScenarioInfo["params"] };
  filter: (p: PartInfo) => boolean;
  failed: (p: PartInfo) => boolean;
  fail: (p: PartInfo) => PartCommand;
  /** Shown in the log when the team tries to undo it. */
  undoText?: string;
}): Scenario {
  const info: ScenarioInfo = { ...def.info, params: def.info.params ?? [{ key: "part", label: "PART", kind: "part" }] };
  return {
    info,
    candidates: (parts) => parts.filter(def.filter),
    target: async (ctx) => partLabel(await targetPart(ctx)),
    async start(ctx) {
      const p = await targetPart(ctx);
      await ctx.apply(def.fail(p));
      ctx.log(`${info.title.toUpperCase()}: ${partLabel(p)}`);
    },
    async tick(ctx): Promise<ScenarioTick> {
      const p = await targetPart(ctx);
      if (!def.failed(p)) {
        await ctx.apply(def.fail(p));
        const n = ((ctx.state.undo as number | undefined) ?? 0) + 1;
        ctx.state.undo = n;
        if (n === 1 || n % 10 === 0) ctx.log(`${def.undoText ?? "Team tried to restore"} ${partLabel(p)} — still failed (${n}×)`);
      }
      return "active";
    },
    async stop() {
      /* nothing to undo: the part stays as it is until the team works it */
    },
  };
}
