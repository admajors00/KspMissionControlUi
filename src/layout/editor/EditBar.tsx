import { useState } from "react";
import { findItem, groupItems, insertItem, type TabDef, ungroup } from "../../../shared/config/model";
import { useLayout, useServices, useTabs } from "../../app/hooks";
import { PushButton } from "../../ui/components";
import { openImportExport, openPalette, openRoles, openTabDialog } from "../editorState";
import { makeItem } from "../makeItem";
import { useGamePc } from "./useGamePc";

/** Shown at the top of a tab in layout edit mode. */
export function EditBar({ tab }: { tab: TabDef }) {
  const { layout } = useServices();
  const selected = useLayout((s) => s.selected);
  const past = useLayout((s) => s.past.length);
  const future = useLayout((s) => s.future.length);
  const mine = useLayout((s) => !!s.mine);
  const baseFrom = useLayout((s) => s.baseFrom);
  const local = useGamePc();
  const tabs = useTabs();
  const selItem = selected.length === 1 ? findItem(tabs, selected[0])?.item : undefined;
  const [msg, setMsg] = useState<string | null>(null);
  const add = (type: string) => {
    const item = makeItem(type);
    layout.edit((t) => insertItem(t, item, { tab: tab.id }));
  };
  return (
    <div className="edit-bar" role="region" aria-label="Layout editor" style={{ gridColumn: "span 12" }}>
      <div className="edit-bar-row">
        <strong>LAYOUT EDIT — {tab.name}</strong>
        <span className="dim">
          DRAG A NAMEPLATE TO MOVE: ONTO A PANEL'S SIDE = BESIDE IT, ITS TOP / BOTTOM EDGE = ABOVE / BELOW IT, A TAB = SEND THERE (CTRL COPIES) · DRAG RIGHT / BOTTOM EDGES TO RESIZE · CLICK TO SELECT, SHIFT-CLICK FOR MORE
        </span>
      </div>
      <div className="edit-bar-row">
        <PushButton label="+ PANEL" face="amber" onPress={() => openPalette({ tab: tab.id })} title="Pick from every panel type" />
        <PushButton label="+ SPACER" onPress={() => add("spacer")} title="An empty block to make room; resizable" />
        <PushButton label="+ GROUP" onPress={() => add("group")} title="A container: panels inside move and copy together" />
        <PushButton
          label={`GROUP SELECTED${selected.length ? ` (${selected.length})` : ""}`}
          disabled={!selected.length}
          onPress={() => {
            const { tabs: next } = groupItems(layout.tabs(), selected);
            layout.edit(() => next);
            layout.clearSelected();
          }}
          title="Put the selected items (in the same place) into a new group"
        />
        <PushButton label="UNGROUP" disabled={selItem?.kind !== "group"} onPress={() => (layout.edit((t) => ungroup(t, selected[0])), layout.clearSelected())} title="Dissolve the selected group, keeping its items" />
        <span className="edit-sep" />
        <PushButton label="↶ UNDO" disabled={!past} onPress={() => layout.undo()} title="Ctrl+Z" />
        <PushButton label="↷ REDO" disabled={!future} onPress={() => layout.redo()} title="Ctrl+Shift+Z" />
        <PushButton label="DONE" face="amber" onPress={() => layout.setEditing(false)} />
      </div>
      <div className="edit-bar-row">
        <PushButton label="TAB SETTINGS" onPress={() => openTabDialog(tab.id)} title="Name, subtitle, who sees it, duplicate, delete" />
        <PushButton
          label="RESET TAB"
          onPress={() => {
            if (!confirm(`Replace ${tab.name} with the default's version of it?`)) return;
            if (!layout.resetTab(tab.id)) setMsg(`THE DEFAULT HAS NO "${tab.name}" TAB.`);
          }}
        />
        <PushButton label="EXPORT / IMPORT" onPress={openImportExport} />
        <PushButton label="ROLES & PERMISSIONS" onPress={openRoles} />
        <span className="edit-sep" />
        <span className="dim">{mine ? "USING YOUR OWN LAYOUT (THIS BROWSER)" : `FOLLOWING THE PROJECT DEFAULT${baseFrom === "server" ? "" : " (AS BUILT)"}`}</span>
        {mine && (
          <PushButton
            label="USE DEFAULT"
            onPress={() => {
              if (confirm("Drop your own layout and follow the project default? (Undo brings it back.)")) layout.followDefault();
            }}
          />
        )}
        <PushButton
          label="SAVE AS DEFAULT"
          face="red"
          disabled={!local}
          title={local ? "Write this layout to config/default-ui.json: what every browser without its own layout starts from" : "Only a browser on the game PC can change the project default"}
          onPress={async () => {
            if (!confirm("Make this layout the project default (config/default-ui.json)? Everyone following the default gets it on their next load.")) return;
            const err = await layout.saveAsDefault(layout.tabs());
            setMsg(err ? `NOT SAVED: ${err}` : "SAVED AS THE PROJECT DEFAULT (config/default-ui.json). COMMIT IT TO KEEP IT IN GIT.");
          }}
        />
      </div>
      {msg && (
        <div className="edit-bar-row">
          <span className="screen amber" style={{ flex: 1, padding: "4px 8px" }}>
            {msg}
          </span>
          <button className="chip" onClick={() => setMsg(null)}>
            OK
          </button>
        </div>
      )}
    </div>
  );
}
