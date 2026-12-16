import { newId } from "../../../shared/config/model";
import { useApiCatalog } from "../../app/hooks";
import type { SettingsProps } from "../../app/panel";
import { PushButton } from "../../ui/components";
import { SwitchEditor } from "./SwitchEditor";
import { PartsPoll, type SwitchesConfig } from "./SwitchesPanel";
import { COMMAND_PRESETS, type SwitchDef } from "./switchTargets";

export function SwitchesSettings({ config: { switches }, setConfig }: SettingsProps<SwitchesConfig>) {
  const api = useApiCatalog();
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
        {api.filter((a) => a.isAction).map((a) => (
          <option key={a.apistring} value={a.apistring}>
            {a.name}
          </option>
        ))}
      </datalist>
      <datalist id="sw-state-keys">
        {api.filter((a) => !a.isAction).map((a) => (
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
