import { useState } from "react";
import { allItems, duplicateTab, moveTab, removeTab, updateTab } from "../../../shared/config/model";
import { useRoles, useServices, useTabs } from "../../app/hooks";
import { PushButton } from "../../ui/components";
import { closeDialog } from "../editorState";
import { EditorDialog } from "./EditorDialog";

/** A tab's name, subtitle, order and who sees it. */
export function TabSettings({ id }: { id: string }) {
  const { layout } = useServices();
  const tabs = useTabs();
  const roles = useRoles();
  const i = tabs.findIndex((t) => t.id === id);
  const tab = tabs[i];
  const [name, setName] = useState(tab?.name ?? "");
  const [sub, setSub] = useState(tab?.sub ?? "");
  const [vis, setVis] = useState<string[]>(tab?.roles ?? []);
  if (!tab) return null;
  return (
    <EditorDialog title={`TAB — ${tab.name}`}>
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          layout.edit((t) => updateTab(t, id, { name, sub, roles: vis }));
          closeDialog();
        }}
      >
        <div className="row">
          <label className="field">
            NAME
            <input autoFocus value={name} maxLength={24} onChange={(e) => setName(e.target.value.toUpperCase())} />
          </label>
          <label className="field">
            SUBTITLE
            <input value={sub} maxLength={24} onChange={(e) => setSub(e.target.value.toUpperCase())} />
          </label>
        </div>
        <div className="field">
          WHO SEES THIS TAB (NONE TICKED = EVERYONE)
          <div className="sw-roles">
            {roles.map((r) => (
              <label key={r.id} title={r.description}>
                <input type="checkbox" checked={vis.includes(r.id)} onChange={(e) => setVis(e.target.checked ? [...vis, r.id] : vis.filter((x) => x !== r.id))} />
                {r.name}
              </label>
            ))}
          </div>
          <span className="dim" style={{ fontSize: 11 }}>
            IN LAYOUT EDIT EVERY TAB SHOWS. A BROWSER WITH NO ROLE SEES ONLY TABS LEFT OPEN TO EVERYONE.
          </span>
        </div>
        <div className="row">
          <PushButton label="◀ MOVE LEFT" disabled={i === 0} onPress={() => layout.edit((t) => moveTab(t, id, i - 1))} />
          <PushButton label="MOVE RIGHT ▶" disabled={i === tabs.length - 1} onPress={() => layout.edit((t) => moveTab(t, id, i + 1))} />
          <PushButton
            label="DUPLICATE TAB"
            onPress={() => {
              const r = duplicateTab(layout.tabs(), id);
              layout.edit(() => r.tabs);
              closeDialog();
              if (r.id) location.hash = `/${r.id}`;
            }}
          />
          <PushButton
            label="DELETE TAB"
            face="red"
            disabled={tabs.length <= 1}
            onPress={() => {
              if (!confirm(`Delete the ${tab.name} tab and its ${allItems(tab.items).length} item(s)? (Undo brings it back.)`)) return;
              layout.edit((t) => removeTab(t, id));
              closeDialog();
              location.hash = `/${tabs[i === 0 ? 1 : 0].id}`;
            }}
          />
        </div>
        <div className="row">
          <PushButton label="CANCEL" onPress={closeDialog} />
          <button className="pb amber-face" type="submit">
            <span className="pip" />
            APPLY
          </button>
        </div>
      </form>
    </EditorDialog>
  );
}
