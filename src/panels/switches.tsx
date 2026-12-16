import { useMemo } from "react";
import { asBool } from "../api/protocol";
import type { PanelItem } from "../../shared/config/model";
import { newId } from "../../shared/config/model";
import { partLabel } from "../../shared/parts/types";
import { useActionKeys, useReadableKeys } from "../state/catalog";
import { useMyRole, useRoles } from "../state/ops";
import { partCommand, useParts, usePartsPolling } from "../state/parts";
import { send, useMC, useSignal, useTelemetry } from "../state/store";
import { GuardedSwitch, PushButton } from "../ui/components";
import type { SettingsProps } from "./registry";
import {
  COMMAND_PRESETS,
  type CommandTarget,
  type PartTarget,
  type SwitchDef,
  type SwitchStyle,
  type Tone,
  commandToSend,
  mayOperate,
  partActions,
  partCommandFor,
  partState,
  sanitizeSwitches,
} from "./switchTargets";

const switchesOf = (item: PanelItem) => sanitizeSwitches(item.config?.switches);
const EMPTY: never[] = [];

/** The operator's own switch panel: each switch is connected to a game command or to one part's action. */
export function SwitchesPanel({ item }: { item: PanelItem }) {
  const switches = useMemo(() => switchesOf(item), [item]);
  const hasParts = switches.some((s) => s.target.kind === "part");
  if (!switches.length) return <div className="screen dim">NO SWITCHES YET: IN LAYOUT EDIT, PRESS ⚙ TO ADD AND CONNECT SOME</div>;
  return (
    <div className="sw-grid">
      {hasParts && <PartsPoll />}
      {switches.map((s) => (s.target.kind === "part" ? <PartSwitch key={s.id} sw={s} target={s.target} /> : <CommandSwitch key={s.id} sw={s} target={s.target} />))}
    </div>
  );
}

function PartsPoll() {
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
  const [raw] = useTelemetry(target.stateKey ? [target.stateKey] : EMPTY);
  const on = target.stateKey ? (asBool(raw) ?? false) : undefined;
  const { ok, why } = usePermission(sw);
  const cmd = commandToSend(target, on);
  return <Switch sw={sw} on={on} ok={ok} why={why} fire={() => send(cmd)} detail={cmd} />;
}

function PartSwitch({ sw, target }: { sw: SwitchDef; target: PartTarget }) {
  const parts = useParts((s) => s.parts);
  const krpc = useMC((s) => s.krpcLink);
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
        const cmd = partCommandFor(useParts.getState().parts, target);
        if (cmd) await partCommand(cmd);
      }}
    />
  );
}

// ---------- settings ----------

const STYLES: { id: SwitchStyle; label: string }[] = [
  { id: "toggle", label: "TOGGLE (LIT WHEN ON)" },
  { id: "push", label: "PUSH BUTTON" },
  { id: "guarded", label: "GUARDED SWITCH" },
];

export function SwitchesSettings({ item, setConfig }: SettingsProps) {
  const switches = switchesOf(item);
  const save = (next: SwitchDef[]) => setConfig({ switches: next });
  const patch = (i: number, p: Partial<SwitchDef>) => save(switches.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= switches.length) return;
    const next = [...switches];
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
  };
  return (
    <div className="sw-settings">
      <PartsPoll />
      <datalist id="sw-actions">
        {useActionKeys().map((a) => (
          <option key={a.apistring} value={a.apistring}>
            {a.name}
          </option>
        ))}
      </datalist>
      <datalist id="sw-state-keys">
        {useReadableKeys().map((a) => (
          <option key={a.apistring} value={a.apistring}>
            {a.name}
          </option>
        ))}
      </datalist>
      {switches.length === 0 && <div className="dim" style={{ fontSize: 12 }}>NO SWITCHES. ADD ONE BELOW.</div>}
      {switches.map((s, i) => (
        <SwitchEditor key={s.id} sw={s} onChange={(p) => patch(i, p)} onUp={() => move(i, -1)} onDown={() => move(i, 1)} onDelete={() => save(switches.filter((_, j) => j !== i))} first={i === 0} last={i === switches.length - 1} />
      ))}
      <div className="row">
        <PushButton label="+ GAME COMMAND SWITCH" onPress={() => save([...switches, { id: newId("s"), label: "SAS", style: "toggle", target: { ...COMMAND_PRESETS[0].target } }])} />
        <PushButton label="+ PART SWITCH" onPress={() => save([...switches, { id: newId("s"), label: "PART", style: "toggle", target: { kind: "part", part: "", action: "solar" } }])} />
      </div>
    </div>
  );
}

function SwitchEditor(props: { sw: SwitchDef; onChange: (p: Partial<SwitchDef>) => void; onUp: () => void; onDown: () => void; onDelete: () => void; first: boolean; last: boolean }) {
  const { sw, onChange } = props;
  const roles = useRoles();
  const t = sw.target;
  return (
    <fieldset className="sw-edit">
      <legend>
        {sw.label || "SWITCH"}
        <span className="sw-edit-tools">
          <button type="button" onClick={props.onUp} disabled={props.first} aria-label="Move up" title="Move up">▲</button>
          <button type="button" onClick={props.onDown} disabled={props.last} aria-label="Move down" title="Move down">▼</button>
          <button type="button" onClick={props.onDelete} aria-label="Delete switch" title="Delete switch">✕</button>
        </span>
      </legend>
      <div className="sw-edit-row">
        <label className="field">
          LABEL
          <input value={sw.label} maxLength={24} onChange={(e) => onChange({ label: e.target.value.toUpperCase() })} />
        </label>
        <label className="field">
          STYLE
          <select value={sw.style} onChange={(e) => onChange({ style: e.target.value as SwitchStyle })}>
            {STYLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          COLOUR
          <select value={sw.tone ?? ""} onChange={(e) => onChange({ tone: (e.target.value || undefined) as Tone | undefined })}>
            <option value="">GREEN (DEFAULT)</option>
            <option value="amber">AMBER</option>
            <option value="red">RED</option>
          </select>
        </label>
        <label className="field">
          CONNECTED TO
          <select
            value={t.kind}
            onChange={(e) => onChange({ target: e.target.value === "part" ? { kind: "part", part: "", action: "solar" } : { ...COMMAND_PRESETS[0].target } })}
          >
            <option value="command">GAME COMMAND</option>
            <option value="part">A PART (KRPC)</option>
          </select>
        </label>
      </div>
      {t.kind === "command" ? <CommandEditor sw={sw} t={t} onChange={onChange} /> : <PartEditor t={t} onChange={(target) => onChange({ target })} />}
      <div className="field">
        WHO MAY USE IT (NONE TICKED = ANY ROLE THAT MAY COMMAND)
        <div className="sw-roles">
          {roles.map((r) => (
            <label key={r.id} title={r.description}>
              <input
                type="checkbox"
                checked={!!sw.roles?.includes(r.id)}
                onChange={(e) => onChange({ roles: e.target.checked ? [...(sw.roles ?? []), r.id] : (sw.roles ?? []).filter((x) => x !== r.id) })}
              />
              {r.name}
            </label>
          ))}
        </div>
      </div>
    </fieldset>
  );
}

function CommandEditor({ sw, t, onChange }: { sw: SwitchDef; t: CommandTarget; onChange: (p: Partial<SwitchDef>) => void }) {
  const preset = COMMAND_PRESETS.find((p) => p.target.command === t.command && (p.target.arg ?? "") === (t.arg ?? "") && !!p.target.toggle === !!t.toggle);
  const groups = [...new Set(COMMAND_PRESETS.map((p) => p.group))];
  const setT = (p: Partial<CommandTarget>) => onChange({ target: { ...t, ...p } });
  return (
    <div className="sw-edit-row">
      <label className="field">
        COMMAND
        <select
          value={preset?.id ?? "custom"}
          onChange={(e) => {
            const p = COMMAND_PRESETS.find((x) => x.id === e.target.value);
            if (p) onChange({ target: { ...p.target }, label: sw.label === "SWITCH" || !sw.label || COMMAND_PRESETS.some((x) => x.label === sw.label) ? p.label : sw.label, style: p.style, tone: p.tone });
            else setT({ toggle: false });
          }}
        >
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {COMMAND_PRESETS.filter((p) => p.group === g).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </optgroup>
          ))}
          <option value="custom">CUSTOM TELEMACHUS ACTION…</option>
        </select>
      </label>
      {!preset && (
        <>
          <label className="field">
            ACTION KEY
            <input list="sw-actions" value={t.command} placeholder="e.g. f.ag5" onChange={(e) => setT({ command: e.target.value.trim() })} spellCheck={false} />
          </label>
          <label className="field">
            ARGUMENT
            <input value={t.arg ?? ""} placeholder="(none)" disabled={!!t.toggle} onChange={(e) => setT({ arg: e.target.value })} spellCheck={false} />
          </label>
          <label className="field">
            STATUS LAMP KEY
            <input list="sw-state-keys" value={t.stateKey ?? ""} placeholder="e.g. v.ag5Value" onChange={(e) => setT({ stateKey: e.target.value.trim() || undefined })} spellCheck={false} />
          </label>
          <label className="field sw-check">
            <input type="checkbox" checked={!!t.toggle} disabled={!t.stateKey} onChange={(e) => setT({ toggle: e.target.checked })} />
            SEND [TRUE]/[FALSE] OPPOSITE TO THE LAMP
          </label>
        </>
      )}
      <div className="dim sw-sends">SENDS {commandToSend(t, false)}{t.toggle ? ` / ${commandToSend(t, true)}` : ""}</div>
    </div>
  );
}

function PartEditor({ t, onChange }: { t: PartTarget; onChange: (t: PartTarget) => void }) {
  const parts = useParts((s) => s.parts);
  const krpc = useMC((s) => s.krpcLink);
  const part = parts.find((p) => partLabel(p) === t.part);
  const options = part ? partActions(part) : [];
  const keyOf = (o: { action: string; resource?: string; index?: number; name?: string }) => `${o.action}|${o.resource ?? ""}|${o.index ?? ""}|${o.name ?? ""}`;
  return (
    <div className="sw-edit-row">
      <label className="field">
        PART (FOLLOWED CRAFT)
        <select
          value={t.part}
          onChange={(e) => {
            const p = parts.find((x) => partLabel(x) === e.target.value);
            const first = p ? partActions(p)[0] : undefined;
            onChange({ kind: "part", part: e.target.value, action: first?.action ?? t.action, resource: first?.resource, index: first?.index, name: first?.name });
          }}
        >
          <option value="">{krpc === "open" ? "PICK A PART…" : "NEEDS THE KRPC LINK"}</option>
          {t.part && !part && <option value={t.part}>{t.part} (NOT ON THIS CRAFT)</option>}
          {parts
            .filter((p) => partActions(p).length > 0)
            .map((p) => (
              <option key={p.id} value={partLabel(p)}>
                {partLabel(p)}
              </option>
            ))}
        </select>
      </label>
      <label className="field">
        ACTION
        <select
          value={keyOf(t)}
          onChange={(e) => {
            const o = options.find((x) => keyOf(x) === e.target.value);
            if (o) onChange({ kind: "part", part: t.part, action: o.action, resource: o.resource, index: o.index, name: o.name });
          }}
        >
          {!options.some((o) => keyOf(o) === keyOf(t)) && <option value={keyOf(t)}>{t.action.toUpperCase()}</option>}
          {options.map((o) => (
            <option key={keyOf(o)} value={keyOf(o)}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <div className="dim sw-sends">PARTS ARE FOUND BY NAME TAG (OR NUMBERED TITLE) ON WHICHEVER CRAFT YOU FOLLOW.</div>
    </div>
  );
}
