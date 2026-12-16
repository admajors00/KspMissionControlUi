import { BOARD_TITLES, BOARDS, type SwitchboardKind } from "../../../shared/ops/roles";
import type { SettingsProps } from "../../app/panel";
import type { SwitchboardConfig } from "./SwitchboardPanel";

export function SwitchboardSettings({ config, setConfig }: SettingsProps<SwitchboardConfig>) {
  return (
    <label className="field">
      BOARD
      <select value={config.kind} onChange={(e) => setConfig({ kind: e.target.value as SwitchboardKind })}>
        {BOARDS.map((b) => (
          <option key={b} value={b}>
            {BOARD_TITLES[b]}
          </option>
        ))}
      </select>
    </label>
  );
}
