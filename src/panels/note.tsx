import type { PanelItem } from "../../shared/config/model";
import type { SettingsProps } from "./registry";

const textOf = (item: PanelItem) => (typeof item.config?.text === "string" ? item.config.text : "");

/** Free text: lines starting with "- " or "[ ] " become a list, everything else a paragraph. */
export function NotePanel({ item }: { item: PanelItem }) {
  const text = textOf(item).trim();
  if (!text) return <div className="screen dim">EMPTY NOTE: IN LAYOUT EDIT, PRESS ⚙ TO WRITE IT</div>;
  return (
    <div className="screen note-text">
      {text.split("\n").map((line, i) =>
        /^\s*(-|\[ ?\]|\[x\])\s/i.test(line) ? (
          <div key={i} className="note-li">
            {line.replace(/^\s*-\s/, "• ").replace(/^\s*\[ ?\]\s/, "☐ ").replace(/^\s*\[x\]\s/i, "☑ ")}
          </div>
        ) : (
          <div key={i}>{line || " "}</div>
        ),
      )}
    </div>
  );
}

export function NoteSettings({ item, setConfig }: SettingsProps) {
  return (
    <label className="field">
      TEXT (LINES STARTING WITH "- " OR "[ ] " BECOME LIST ITEMS)
      <textarea rows={8} value={textOf(item)} onChange={(e) => setConfig({ text: e.target.value })} style={{ width: "100%", fontFamily: "var(--tech)" }} />
    </label>
  );
}
