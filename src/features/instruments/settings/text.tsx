import type { SettingsProps } from "../../../app/panel";
import type { TextConfig } from "../../../core/layout/instruments";
import { ConditionList } from "../ItemTable";

/** Settings of the text module. */

export function TextSettings({ config, setConfig }: SettingsProps<TextConfig>) {
  return (
    <div className="mod-opts">
      <label>
        STYLE
        <select value={config.style} onChange={(e) => setConfig({ style: e.target.value as TextConfig["style"] })}>
          <option value="note">NOTE (- AND [ ] LINES BECOME A LIST)</option>
          <option value="screen">SCREEN</option>
          <option value="center">SCREEN, CENTRED</option>
          <option value="alert">ALERT (AMBER)</option>
          <option value="hint">SMALL HINT LINE</option>
        </select>
      </label>
      <label className="wide">
        TEXT ({"{v.altitude:dist}"} SHOWS A VALUE)
        <textarea rows={6} value={config.text} onChange={(e) => setConfig({ text: e.target.value })} />
      </label>
      <label className="wide">
        SHOWN ONLY WHILE (EMPTY = ALWAYS)
        <ConditionList value={config.when ?? []} onChange={(when) => setConfig({ when: when.length ? when : undefined })} />
      </label>
    </div>
  );
}
