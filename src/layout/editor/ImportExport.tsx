import { useMemo, useState } from "react";
import { allItems, sanitizeTabs } from "../../../shared/config/model";
import { useServices, useTabs } from "../../app/hooks";
import { BUILTIN_CONFIG } from "../../core/layout/builtin";
import { downloadText } from "../../core/lib/dom";
import { PushButton } from "../../ui/components";
import { closeDialog } from "../editorState";
import { EditorDialog } from "./EditorDialog";

/** The layout as JSON: back it up, share it, load one. */
export function ImportExport() {
  const { layout } = useServices();
  const tabs = useTabs();
  const [text, setText] = useState(() => JSON.stringify({ version: 2, tabs }, null, 2));
  const [err, setErr] = useState("");
  const size = useMemo(() => `${tabs.length} TABS, ${tabs.reduce((n, t) => n + allItems(t.items).length, 0)} ITEMS`, [tabs]);
  return (
    <EditorDialog title="LAYOUT EXPORT / IMPORT" wide>
      <p className="dim" style={{ margin: 0, fontSize: 12 }}>
        YOUR LAYOUT ({size}) AS JSON: COPY OR DOWNLOAD IT TO BACK IT UP OR SHARE IT; PASTE ONE AND APPLY TO LOAD IT. ROLES ARE NOT PART OF IT.
      </p>
      <textarea className="layout-json" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label="Layout JSON" />
      {err && <div className="screen amber">{err}</div>}
      <div className="row">
        <PushButton label="COPY" onPress={() => navigator.clipboard?.writeText(text)} />
        <PushButton
          label="DOWNLOAD"
          onPress={() => downloadText("mission-control-layout.json", text, "application/json")}
        />
        <label className="pb" style={{ cursor: "pointer" }}>
          <span className="pip" />
          OPEN FILE…
          <input
            type="file"
            accept="application/json,.json"
            style={{ display: "none" }}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setText(await f.text());
            }}
          />
        </label>
        <PushButton
          label="FACTORY LAYOUT"
          face="red"
          onPress={() => {
            if (confirm("Replace your layout with the factory one (the twelve original stations)? Undo brings yours back.")) {
              layout.edit(() => structuredClone(BUILTIN_CONFIG.tabs));
              closeDialog();
            }
          }}
        />
        <span className="edit-sep" />
        <PushButton label="CANCEL" onPress={closeDialog} />
        <button
          className="pb amber-face"
          onClick={() => {
            try {
              const raw = JSON.parse(text);
              const next = sanitizeTabs(Array.isArray(raw) ? raw : raw.tabs);
              layout.edit(() => next);
              closeDialog();
            } catch (e) {
              setErr(`INVALID LAYOUT: ${(e as Error).message}`);
            }
          }}
        >
          <span className="pip" />
          APPLY
        </button>
      </div>
    </EditorDialog>
  );
}
