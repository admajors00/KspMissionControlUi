import { useState } from "react";
import { findItem, type GroupItem, insertItem } from "../../../shared/config/model";
import { useServices, useTabs } from "../../app/hooks";
import { CATEGORIES, type PanelTypeDef } from "../../app/panel";
import { endDrag, startNewDrag } from "../drag";
import { closeDialog } from "../editorState";
import { makeItem } from "../makeItem";
import { PANEL_TYPES } from "../registry";

/** A side drawer, so panels can be dragged out of it onto the grid. */
export function Palette({ dest }: { dest: { tab: string; group?: string | null } }) {
  const { layout } = useServices();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("ALL");
  const tabs = useTabs();
  const where = dest.group ? `INTO ${findItem(tabs, dest.group)?.item.kind === "group" ? ((findItem(tabs, dest.group)!.item as GroupItem).title ?? "GROUP") : "GROUP"}` : `ON ${tabs.find((t) => t.id === dest.tab)?.name ?? ""}`;
  const blocks: { type: string; title: string; description: string; category: string }[] = [
    { type: "spacer", title: "SPACER", description: "Empty, resizable space to line panels up.", category: "LAYOUT" },
    { type: "group", title: "GROUP", description: "A framed container: everything in it moves, copies and resizes together.", category: "LAYOUT" },
    ...[...PANEL_TYPES.values()].map((t: PanelTypeDef) => ({ type: t.type, title: t.title, description: t.description, category: t.category })),
  ];
  const cats = ["ALL", "LAYOUT", ...CATEGORIES];
  const shown = blocks.filter((b) => (cat === "ALL" || b.category === cat) && (!q || `${b.title} ${b.description} ${b.type}`.toLowerCase().includes(q.toLowerCase())));
  const add = (type: string) => {
    const item = makeItem(type);
    layout.edit((t) => insertItem(t, item, dest));
    closeDialog();
  };
  return (
    <aside className="palette" role="dialog" aria-label="Add a panel" onKeyDown={(e) => e.key === "Escape" && closeDialog()}>
      <div className="palette-head">
        <strong>ADD {where}</strong>
        <button className="chip" onClick={closeDialog} aria-label="Close">
          ✕
        </button>
      </div>
      <input autoFocus className="palette-search" placeholder="SEARCH PANELS…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search panels" />
      <div className="palette-cats" role="tablist">
        {cats.map((c) => (
          <button key={c} role="tab" aria-selected={cat === c} className={`chip ${cat === c ? "on" : ""}`} onClick={() => setCat(c)}>
            {c}
          </button>
        ))}
      </div>
      <p className="dim" style={{ fontSize: 11, margin: 0 }}>
        CLICK TO ADD, OR DRAG ONTO THE CONSOLE.
      </p>
      <div className="palette-list">
        {shown.map((b) => (
          <button key={b.type} className="palette-card" draggable onDragStart={(e) => startNewDrag(e, b.type)} onDragEnd={endDrag} onClick={() => add(b.type)} title={b.description}>
            <b>{b.title}</b>
            <span className="dim">{b.category}</span>
            <small>{b.description}</small>
          </button>
        ))}
        {!shown.length && <div className="dim">NOTHING MATCHES.</div>}
      </div>
    </aside>
  );
}
