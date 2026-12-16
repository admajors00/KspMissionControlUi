import { addTab, copyItemToTab, findItem, moveItem } from "../../../shared/config/model";
import { useServices, useTabs } from "../../app/hooks";
import { PushButton } from "../../ui/components";
import { closeDialog } from "../editorState";
import { titleOf } from "../registry";
import { EditorDialog } from "./EditorDialog";

/** Move or copy an item to another tab. */
export function SendTo({ id }: { id: string }) {
  const { layout } = useServices();
  const tabs = useTabs();
  const f = findItem(tabs, id);
  if (!f) return null;
  const name = f.item.kind === "panel" ? titleOf(f.item) : f.item.kind === "group" ? f.item.title || "GROUP" : "SPACER";
  return (
    <EditorDialog title={`SEND "${name}" TO A TAB`}>
      <div className="sendto">
        {tabs.map((t) => (
          <div key={t.id} className="sendto-row">
            <b>{t.name}</b>
            <span className="dim">{t.sub}</span>
            <PushButton label="MOVE HERE" disabled={t.id === f.tab.id && !f.parent} onPress={() => (layout.edit((x) => moveItem(x, id, { tab: t.id })), closeDialog())} />
            <PushButton label="COPY HERE" onPress={() => (layout.edit((x) => copyItemToTab(x, id, t.id)), closeDialog())} />
          </div>
        ))}
        <div className="sendto-row">
          <b>NEW TAB</b>
          <span />
          <PushButton
            label="MOVE TO NEW"
            onPress={() => {
              const nm = prompt("Name of the new tab?", name)?.trim();
              if (!nm) return;
              layout.edit((x) => {
                const r = addTab(x, nm);
                return moveItem(r.tabs, id, { tab: r.id });
              });
              closeDialog();
            }}
          />
          <PushButton
            label="COPY TO NEW"
            onPress={() => {
              const nm = prompt("Name of the new tab?", name)?.trim();
              if (!nm) return;
              layout.edit((x) => {
                const r = addTab(x, nm);
                return copyItemToTab(r.tabs, id, r.id);
              });
              closeDialog();
            }}
          />
        </div>
      </div>
    </EditorDialog>
  );
}
