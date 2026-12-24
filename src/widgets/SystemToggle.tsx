import { useMissingMod, useSend, useSignal, useTelemetry } from "../app/hooks";
import { action, asBool } from "../core/api/protocol";
import { PushButton } from "../ui/components";

/** Toggle that sends an explicit target state (opposite of live telemetry) to avoid latency double-toggles. */
export function SystemToggle(props: { label: string; cmd: string; stateKey: string; tone?: "green" | "amber" | "red" }) {
  const send = useSend();
  const [raw] = useTelemetry([props.stateKey]);
  const { canCommand } = useSignal();
  const missing = useMissingMod()(props.cmd);
  const on = canCommand ? asBool(raw) ?? false : false;
  return (
    <PushButton
      label={props.label}
      lit={on}
      tone={props.tone}
      disabled={!canCommand || !!missing}
      onPress={() => send(action(props.cmd, !on))}
      title={missing ?? `${props.cmd}[${!on}]`}
    />
  );
}
