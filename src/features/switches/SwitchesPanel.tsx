import { useLinkState, useMissingMod, useMyRole, useParts, usePartsPolling, useRoles, useSend, useServices, useSignal, useTelemetry } from "../../app/hooks";
import { asBool } from "../../core/api/protocol";
import { KRPC } from "../../core/links/ids";
import { GuardedSwitch, PushButton } from "../../ui/components";
import { type CommandTarget, commandToSend, mayOperate, partCommandFor, partState, type PartTarget, type SwitchDef } from "./switchTargets";

export interface SwitchesConfig {
  switches: SwitchDef[];
}

const EMPTY: never[] = [];

/** The operator's own switch panel: each switch is connected to a game command or to one part's action. */
export function SwitchesPanel({ config: { switches } }: { config: SwitchesConfig }) {
  const hasParts = switches.some((s) => s.target.kind === "part");
  if (!switches.length) return <div className="screen dim">NO SWITCHES YET: IN LAYOUT EDIT, PRESS ⚙ TO ADD AND CONNECT SOME</div>;
  return (
    <div className="sw-grid">
      {hasParts && <PartsPoll />}
      {switches.map((s) => (s.target.kind === "part" ? <PartSwitch key={s.id} sw={s} target={s.target} /> : <CommandSwitch key={s.id} sw={s} target={s.target} />))}
    </div>
  );
}

/** Reads the craft's parts while something on screen needs them. */
export function PartsPoll() {
  usePartsPolling();
  return null;
}

function usePermission(sw: SwitchDef): { ok: boolean; why?: string } {
  const { canCommand } = useSignal();
  const role = useMyRole();
  const roles = useRoles();
  if (!canCommand) return { ok: false, why: "No uplink, or this role may not command" };
  if (!mayOperate(sw, role, true)) return { ok: false, why: `Only ${sw.roles!.map((r) => roles.find((x) => x.id === r)?.name ?? r).join(", ")}` };
  return { ok: true };
}

function Switch(props: { sw: SwitchDef; on: boolean | undefined; ok: boolean; why?: string; fire: () => Promise<unknown> | void; detail: string }) {
  const { sw } = props;
  if (sw.style === "guarded") return <GuardedSwitch label={sw.label} onFire={props.fire} disabled={!props.ok} armMs={sw.tone === "red" ? 2000 : undefined} />;
  return <PushButton label={sw.label} lit={!!props.on} tone={sw.tone} face={sw.style === "push" && sw.tone === "red" ? "red" : undefined} disabled={!props.ok} onPress={props.fire} title={props.ok ? props.detail : props.why} />;
}

function CommandSwitch({ sw, target }: { sw: SwitchDef; target: CommandTarget }) {
  const send = useSend();
  const [raw] = useTelemetry(target.stateKey ? [target.stateKey] : EMPTY);
  const on = target.stateKey ? (asBool(raw) ?? false) : undefined;
  const { ok, why } = usePermission(sw);
  const cmd = commandToSend(target, on);
  const missing = useMissingMod()(cmd);
  return <Switch sw={sw} on={on} ok={ok && !missing} why={missing ?? why} fire={() => send(cmd)} detail={cmd} />;
}

function PartSwitch({ sw, target }: { sw: SwitchDef; target: PartTarget }) {
  const { parts: service } = useServices();
  const parts = useParts((s) => s.parts);
  const krpc = useLinkState(KRPC);
  const on = partState(parts, target);
  const perm = usePermission(sw);
  const missing = krpc !== "open" ? "Needs the kRPC link" : on === undefined ? `${target.part} isn't on this craft` : undefined;
  return (
    <Switch
      sw={sw}
      on={on}
      ok={perm.ok && !missing}
      why={missing ?? perm.why}
      detail={`${target.part}: ${target.action}${target.resource ? ` ${target.resource}` : ""}`}
      fire={async () => {
        const cmd = partCommandFor(service.store.getState().parts, target);
        if (cmd) await service.command(cmd);
      }}
    />
  );
}
