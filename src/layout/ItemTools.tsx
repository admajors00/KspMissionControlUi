import { cloneItem, findItem, insertItem, type Item, removeItem } from "../../shared/config/model";
import { useServices } from "../app/hooks";
import { openSendTo, openSettings } from "./editorState";
import { titleOf } from "./registry";

/** Settings, duplicate, send to another tab, delete. */
export function ItemTools({ item, span, height }: { item: Item; span: number; height?: number }) {
  const { layout } = useServices();
  const name = item.kind === "panel" ? titleOf(item) : item.kind === "group" ? item.title || "group" : "spacer";
  return (
    <div className="panel-tools" role="toolbar" aria-label={`${name} layout`} onClick={(e) => e.stopPropagation()}>
      <span className="span-readout" title="Width in columns of 12 · height (auto = fits content)">
        {span}
        {height ? `·${height}` : ""}
      </span>
      <button onClick={() => openSettings(item.id)} title="Settings: title, size, contents" aria-label={`Settings for ${name}`}>
        ⚙
      </button>
      <button
        onClick={() => {
          const f = findItem(layout.tabs(), item.id);
          if (f) layout.edit((t) => insertItem(t, cloneItem(f.item), { tab: f.tab.id, group: f.parent?.id ?? null, index: f.index + 1 }));
        }}
        title="Duplicate"
        aria-label={`Duplicate ${name}`}
      >
        ⧉
      </button>
      <button onClick={() => openSendTo(item.id)} title="Move or copy to another tab" aria-label={`Move or copy ${name} to another tab`}>
        ⇄
      </button>
      <button
        className="x"
        onClick={() => {
          if (item.kind === "group" && item.items.length && !confirm(`Delete the group "${name}" and the ${item.items.length} item(s) in it?`)) return;
          layout.edit((t) => removeItem(t, item.id));
        }}
        title="Delete (Ctrl+Z undoes)"
        aria-label={`Delete ${name}`}
      >
        ✕
      </button>
    </div>
  );
}
