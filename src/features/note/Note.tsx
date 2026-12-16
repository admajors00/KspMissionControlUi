import type { SettingsProps } from "../../app/panel";

export interface NoteConfig {
  text: string;
}

/** Free text: lines starting with "- " or "[ ] " become a list, everything else a paragraph. */
export function NotePanel({ config }: { config: NoteConfig }) {
  const text = config.text.trim();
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

export function NoteSettings({ config, setConfig }: SettingsProps<NoteConfig>) {
  return (
    <label className="field">
      TEXT (LINES STARTING WITH "- " OR "[ ] " BECOME LIST ITEMS)
      <textarea rows={8} value={config.text} onChange={(e) => setConfig({ text: e.target.value })} style={{ width: "100%", fontFamily: "var(--tech)" }} />
    </label>
  );
}
