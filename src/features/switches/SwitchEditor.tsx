import { partLabel } from "../../../shared/parts/types";
import { useLinkState, useParts, useRoles } from "../../app/hooks";
import { KRPC } from "../../core/links/ids";
import { KeyPicker } from "../../widgets/KeyPicker";
import { COMMAND_PRESETS, type CommandTarget, commandToSend, partActions, type PartTarget, type SwitchDef, type SwitchStyle, type Tone } from "./switchTargets";

const STYLES: { id: SwitchStyle; label: string }[] = [
  { id: "toggle", label: "TOGGLE (LIT WHEN ON)" },
  { id: "push", label: "PUSH BUTTON" },
  { id: "guarded", label: "GUARDED SWITCH" },
];

/** One switch: its looks, what it's connected to and who may use it. */
export function SwitchEditor(props: { sw: SwitchDef; onChange: (p: Partial<SwitchDef>) => void; onUp: () => void; onDown: () => void; onDelete: () => void; first: boolean; last: boolean }) {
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
            <KeyPicker value={t.stateKey ?? ""} placeholder="e.g. v.ag5Value" label="Status lamp key" onChange={(k) => setT({ stateKey: k.trim() || undefined })} />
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
  const krpc = useLinkState(KRPC);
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
