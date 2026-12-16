import { useRef, useState } from "react";
import type { TabDef } from "../../shared/config/model";
import { useServices } from "../app/hooks";
import { dragging, dropAt, isPanelDrag } from "../layout/drag";
import { addTabInteractive } from "../layout/editor/addTab";
import { openTabDialog } from "../layout/editorState";

const MIME_TAB = "application/x-mc-tab";

/** The tab strip. In layout edit: drag tabs to reorder, ✎ for settings, + TAB, and drop a panel on a tab to send it there. */
export function TabBar(props: { tabs: TabDef[]; active?: string; onPick: (id: string) => void; editing: boolean }) {
  const { layout } = useServices();
  const [over, setOver] = useState<string | null>(null);
  const draggingTab = useRef<string | null>(null);
  return (
    <nav className={`tabs ${props.editing ? "tabs-editing" : ""}`} role="tablist" aria-label="Stations">
      {props.tabs.map((s, i) => (
        <button
          key={s.id}
          role="tab"
          className={`tab ${over === s.id ? "drop-over" : ""} ${s.roles?.length ? "restricted" : ""}`}
          aria-selected={s.id === props.active}
          onClick={() => props.onPick(s.id)}
          onDoubleClick={props.editing ? () => openTabDialog(s.id) : undefined}
          title={props.editing ? "Drag to reorder · double-click or ✎ for settings · drop a panel here to move it to this tab (Ctrl: copy)" : `Alt+${i + 1}`}
          draggable={props.editing}
          onDragStart={(e) => {
            draggingTab.current = s.id;
            e.dataTransfer.setData(MIME_TAB, s.id);
          }}
          onDragEnd={() => (draggingTab.current = null)}
          onDragOver={(e) => {
            if (!props.editing) return;
            if (!e.dataTransfer.types.includes(MIME_TAB) && !isPanelDrag(e)) return;
            e.preventDefault();
            setOver(s.id);
          }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => {
            setOver(null);
            const tabId = e.dataTransfer.getData(MIME_TAB) || draggingTab.current;
            if (tabId) {
              e.preventDefault();
              if (tabId !== s.id) layout.edit((tabs) => moveTabTo(tabs, tabId, s.id));
              return;
            }
            if (dragging.id || dragging.newType || isPanelDrag(e)) {
              dropAt(layout, e, { tab: s.id });
              props.onPick(s.id);
            }
          }}
        >
          {s.name}
          <small>{s.sub}</small>
          {props.editing && (
            <span
              className="tab-edit"
              role="button"
              aria-label={`Settings for ${s.name}`}
              onClick={(e) => {
                e.stopPropagation();
                openTabDialog(s.id);
              }}
            >
              ✎
            </span>
          )}
        </button>
      ))}
      {props.editing && (
        <button className="tab tab-add" onClick={() => addTabInteractive(layout)} title="Add a tab">
          + TAB
          <small>NEW STATION</small>
        </button>
      )}
    </nav>
  );
}

function moveTabTo(tabs: TabDef[], id: string, target: string): TabDef[] {
  const from = tabs.findIndex((t) => t.id === id);
  const to = tabs.findIndex((t) => t.id === target);
  if (from < 0 || to < 0) return tabs;
  const next = [...tabs];
  const [t] = next.splice(from, 1);
  next.splice(to, 0, t);
  return next;
}
