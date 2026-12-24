import { type CSSProperties, type ReactNode, useMemo, useState } from "react";
import { useLinkState, useMissingMod, useRoleMayCommand, useSend, useSignal } from "../../app/hooks";
import type { ModuleProps } from "../../app/module";
import { WithValues } from "../../app/sources";
import { action, asBool, asNumber } from "../../core/api/protocol";
import type { ButtonsConfig, ControlGate, GuardedConfig, RotaryConfig, SliderConfig, TogglesConfig } from "../../core/layout/instruments";
import { TELEMACHUS } from "../../core/links/ids";
import { GuardedSwitch, PushButton, Rotary } from "../../ui/components";
import { SystemToggle } from "../../widgets/SystemToggle";
import { formatValue } from "./formats";
import { allHold, conditionKeys } from "./logic";

/** The instrument modules that send commands. Every command goes through useSend, so the role's command permission applies. */

/** May this browser press a control? "signal": the craft takes commands. "role": the link is up and the role may command. */
function useMayPress(gate: ControlGate = "signal"): boolean {
  const { canCommand } = useSignal();
  const link = useLinkState(TELEMACHUS);
  const roleOk = useRoleMayCommand();
  return gate === "role" ? link === "open" && roleOk : canCommand;
}

/** Buttons-per-row as a CSS variable (the grid's template is in theme.css); 0 = one row. */
function ButtonRow({ columns, children }: { columns: number; children: ReactNode }) {
  if (columns > 0)
    return (
      <div className="btn-grid cols" style={{ "--cols": columns } as CSSProperties}>
        {children}
      </div>
    );
  return <div className="row">{children}</div>;
}

const NoItems = ({ what }: { what: string }) => <div className="screen dim">NO {what}: IN LAYOUT EDIT, PRESS ⚙ TO ADD SOME</div>;

export function Toggles({ config: { items, columns } }: ModuleProps<TogglesConfig>) {
  if (!items.length) return <NoItems what="SWITCHES" />;
  return (
    <ButtonRow columns={columns}>
      {items.map((t, i) => (
        <SystemToggle key={i} label={t.label} cmd={t.cmd} stateKey={t.stateKey} tone={t.tone} />
      ))}
    </ButtonRow>
  );
}

export function Buttons({ config: { items, columns, gate } }: ModuleProps<ButtonsConfig>) {
  const send = useSend();
  const may = useMayPress(gate);
  const missingMod = useMissingMod();
  const keys = useMemo(() => items.flatMap((b) => [...(b.litKey ? [b.litKey] : []), ...conditionKeys(b.enabledWhen)]), [items]);
  if (!items.length) return <NoItems what="BUTTONS" />;
  return (
    <WithValues keys={keys}>
      {(read) => (
        <ButtonRow columns={columns}>
          {items.map((b, i) => {
            const lit = !!b.litKey && asBool(read(b.litKey)) === true;
            const cmd = lit && b.litCmd ? b.litCmd : b.cmd;
            const missing = missingMod(cmd);
            return (
              <PushButton
                key={i}
                label={lit && b.litLabel ? b.litLabel : b.label}
                lit={b.litKey ? lit : undefined}
                tone={b.tone}
                face={b.face}
                disabled={!may || !cmd || !!missing || !allHold(b.enabledWhen, read)}
                onPress={() => send(cmd)}
                title={missing ?? cmd}
              />
            );
          })}
        </ButtonRow>
      )}
    </WithValues>
  );
}

export function Guarded({ config: { items, justify } }: ModuleProps<GuardedConfig>) {
  const send = useSend();
  const { canCommand } = useSignal();
  const missingMod = useMissingMod();
  if (!items.length) return <NoItems what="SWITCHES" />;
  return (
    <div className={`row ${justify === "center" ? "justify-center" : "justify-around"}`}>
      {items.map((g, i) => (
        <GuardedSwitch key={i} label={g.label} onFire={() => send(g.cmd)} disabled={!canCommand || !g.cmd || !!missingMod(g.cmd)} armMs={g.armMs} title={missingMod(g.cmd)} />
      ))}
    </div>
  );
}

export function RotarySelector({ config: { label, key, cmd, options, sweep, gate, blankWhenLocked } }: ModuleProps<RotaryConfig>) {
  const send = useSend();
  const may = useMayPress(gate);
  if (!options.length) return <NoItems what="POSITIONS" />;
  return (
    <WithValues keys={[key]}>
      {(read) => {
        const v = read(key);
        const value = v === undefined || v === null || (blankWhenLocked && !may) ? undefined : String(v);
        return <Rotary label={label} options={options} value={value} disabled={!may || !cmd} onSelect={(o) => send(action(cmd, o))} sweep={sweep} />;
      }}
    </WithValues>
  );
}

/** A fader that sends its value when let go (dragging would flood the uplink). */
export function Slider({ config }: ModuleProps<SliderConfig>) {
  const { label, key, cmd, min, max, step, format, unit, gate } = config;
  const send = useSend();
  const may = useMayPress(gate);
  const [held, setHeld] = useState<number | null>(null);
  const commit = () => {
    if (held === null) return;
    void send(action(cmd, held));
    setHeld(null);
  };
  return (
    <WithValues keys={[key]}>
      {(read) => {
        const live = asNumber(read(key));
        const shown = held ?? live;
        const { value, unit: u } = formatValue(format, unit, shown);
        return (
          <label className="field">
            {label}: {value}
            {u ? ` ${u}` : ""}
            <input
              type="range"
              min={min}
              max={max}
              step={step}
              value={shown ?? min}
              disabled={!may || !cmd}
              onChange={(e) => setHeld(Number(e.target.value))}
              onPointerUp={commit}
              onKeyUp={commit}
              onBlur={commit}
            />
          </label>
        );
      }}
    </WithValues>
  );
}
