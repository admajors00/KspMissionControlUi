import { type CSSProperties, type DragEvent, type ReactNode, useRef, useState } from "react";
import {
  type Dest,
  type GroupItem,
  type Item,
  MAX_SPAN,
  type PanelItem,
  type TabDef,
  clampHeight,
  clampSpan,
  cloneItem,
  findItem,
  insertItem,
  isStack,
  moveItem,
  moveVertically,
  newId,
  placeVertically,
  removeItem,
  updateItem,
} from "../../shared/config/model";
import { hazardOf, panelType, titleOf } from "../panels/registry";
import { currentTabs, editTabs, toggleSelected, useUi } from "../state/ui";
import { ItemChrome } from "./components";
import { openPalette, openSendTo, openSettings } from "./editorState";

/**
 * A tab's console: items on a 12-column grid. In layout edit mode every item gets a toolbar, can be dragged
 * (onto another item's left/right side to go beside it, its top/bottom edge to go above/below it, into a group, or
 * onto a tab in the tab bar), resized from its right and bottom edges, selected (click, shift/ctrl-click for
 * several) and grouped. Items placed above/below each other share a "stack" (an unframed vertical group).
 */

// ---------- drag and drop ----------

const MIME_ITEM = "application/x-mc-item";
const MIME_NEW = "application/x-mc-new";

/** What's being dragged right now (dataTransfer can't be read during dragover). */
export const dragging: { id: string | null; newType: string | null } = { id: null, newType: null };

export function startItemDrag(e: DragEvent, id: string) {
  dragging.id = id;
  dragging.newType = null;
  e.dataTransfer.setData(MIME_ITEM, id);
  e.dataTransfer.effectAllowed = "copyMove";
}

export function startNewDrag(e: DragEvent, type: string) {
  dragging.newType = type;
  dragging.id = null;
  e.dataTransfer.setData(MIME_NEW, type);
  e.dataTransfer.effectAllowed = "copy";
}

export function endDrag() {
  dragging.id = null;
  dragging.newType = null;
}

const isDrag = (e: DragEvent) => e.dataTransfer.types.includes(MIME_ITEM) || e.dataTransfer.types.includes(MIME_NEW);

/** A new item of a panel type, or "spacer" / "group". */
export function makeItem(type: string): Item {
  if (type === "spacer") return { id: newId("s"), kind: "spacer", span: 2, height: 120 };
  if (type === "group") return { id: newId("g"), kind: "group", span: 12, title: "GROUP", frame: true, items: [] };
  const def = panelType(type);
  return { id: newId("p"), kind: "panel", type, span: def?.span ?? 4, ...(def?.defaultConfig ? { config: def.defaultConfig() } : {}) };
}

/** Drop whatever is being dragged at `dest`. Ctrl/Alt/Meta copies an existing item instead of moving it. */
export function dropAt(e: DragEvent, dest: Dest) {
  e.preventDefault();
  e.stopPropagation();
  const id = e.dataTransfer.getData(MIME_ITEM) || dragging.id;
  const type = e.dataTransfer.getData(MIME_NEW) || dragging.newType;
  endDrag();
  if (type) {
    const item = makeItem(type);
    editTabs((t) => insertItem(t, item, dest));
    if (item.kind === "panel" && panelType(item.type)?.Settings) openSettings(item.id);
    return;
  }
  if (!id) return;
  if (e.ctrlKey || e.altKey || e.metaKey) {
    const f = findItem(currentTabs(), id);
    if (f) editTabs((t) => insertItem(t, cloneItem(f.item), dest));
  } else editTabs((t) => moveItem(t, id, dest));
}

/** Drop whatever is being dragged above or below `targetId` (stacking them). Ctrl/Alt/Meta copies. */
export function dropVertical(e: DragEvent, targetId: string, side: "above" | "below") {
  e.preventDefault();
  e.stopPropagation();
  const id = e.dataTransfer.getData(MIME_ITEM) || dragging.id;
  const type = e.dataTransfer.getData(MIME_NEW) || dragging.newType;
  endDrag();
  if (type) {
    const item = makeItem(type);
    editTabs((t) => placeVertically(t, item, targetId, side));
    if (item.kind === "panel" && panelType(item.type)?.Settings) openSettings(item.id);
    return;
  }
  if (!id || id === targetId) return;
  if (e.ctrlKey || e.altKey || e.metaKey) {
    const f = findItem(currentTabs(), id);
    if (f) editTabs((t) => placeVertically(t, cloneItem(f.item), targetId, side));
  } else editTabs((t) => moveVertically(t, id, targetId, side));
}

/** Which part of an item the pointer is over: top/bottom quarter = above/below, else the left/right half. */
function dropZone(e: DragEvent): DropPos {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const y = (e.clientY - r.top) / Math.max(1, r.height);
  // ~70 px bands, but at least 18 % and at most 30 % of the height, so short and tall items both work
  const edge = Math.max(0.18, Math.min(0.3, 70 / Math.max(1, r.height)));
  if (y < edge) return "above";
  if (y > 1 - edge) return "below";
  return e.clientX < r.left + r.width / 2 ? "before" : "after";
}

// ---------- tab view ----------

export function TabView({ tab, editBar }: { tab: TabDef; editBar?: ReactNode }) {
  const editing = useUi((s) => s.editing);
  return (
    <div className={`grid ${editing ? "grid-editing" : ""}`} data-tab={tab.id}>
      {editing && editBar}
      <ItemList items={tab.items} tab={tab.id} group={null} outer={null} />
      {editing && <DropTail tab={tab.id} group={null} empty={tab.items.length === 0} />}
    </div>
  );
}

/** Where a stack sits in its own container: dropping beside a stacked item goes beside the whole stack. */
interface Outer {
  tab: string;
  group: string | null;
  index: number;
}

function ItemList({ items, tab, group, outer }: { items: Item[]; tab: string; group: string | null; outer: Outer | null }) {
  return (
    <>
      {items.map((it, i) => (
        <ItemView key={it.id} item={it} tab={tab} group={group} index={i} outer={outer} />
      ))}
    </>
  );
}

/** The end of a grid in edit mode: drop here to append; click to add a panel. */
function DropTail({ tab, group, empty }: { tab: string; group: string | null; empty: boolean }) {
  const [over, setOver] = useState(false);
  return (
    <button
      type="button"
      className={`drop-tail ${over ? "over" : ""} ${empty ? "empty" : ""}`}
      style={{ gridColumn: `span ${empty ? 12 : 3}` }}
      onClick={() => openPalette({ tab, group })}
      onDragOver={(e) => {
        if (!isDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        dropAt(e, { tab, group });
      }}
    >
      {empty ? "EMPTY: DRAG PANELS HERE, OR CLICK TO ADD ONE" : "+ ADD PANEL"}
    </button>
  );
}

// ---------- one item ----------

type DropPos = "before" | "after" | "above" | "below" | null;

function ItemView({ item, tab, group, index, outer }: { item: Item; tab: string; group: string | null; index: number; outer: Outer | null }) {
  const editing = useUi((s) => s.editing);
  const selected = useUi((s) => s.selected.includes(item.id));
  const ref = useRef<HTMLElement>(null);
  const [drop, setDrop] = useState<DropPos>(null);
  const [live, setLive] = useState<{ span: number; height?: number } | null>(null);

  const span = live?.span ?? item.span;
  const height = live ? live.height : item.height;
  const style: CSSProperties = { gridColumn: `span ${clampSpan(span)}`, ...(height ? { height } : {}) };

  const edit = editing
    ? {
        onDragOver: (e: DragEvent) => {
          if (!isDrag(e) || dragging.id === item.id) return;
          e.preventDefault();
          e.stopPropagation();
          setDrop(dropZone(e));
        },
        onDragLeave: (e: DragEvent) => {
          if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDrop(null);
        },
        onDrop: (e: DragEvent) => {
          const pos = dropZone(e); // where it was actually dropped, not the last hover
          setDrop(null);
          if (pos === "above" || pos === "below") return dropVertical(e, item.id, pos);
          // beside an item in a stack = beside the whole stack
          if (outer) return dropAt(e, { tab: outer.tab, group: outer.group, index: pos === "after" ? outer.index + 1 : outer.index });
          dropAt(e, { tab, group, index: pos === "after" ? index + 1 : index });
        },
        onClick: (e: React.MouseEvent) => {
          e.stopPropagation(); // a click inside an item never clears the selection
          if ((e.target as HTMLElement).closest("button, input, select, textarea, a, label")) return;
          toggleSelected(item.id, e.shiftKey || e.ctrlKey || e.metaKey);
        },
      }
    : {};
  const cls = `${editing ? "editing" : ""} ${selected ? "selected" : ""} ${drop ? `drop-${drop}` : ""}`;
  const tools = editing && <ItemTools item={item} span={span} height={height} />;
  // in a stack, width belongs to the stack (its own edge resizes it); items there only set their height
  const handles = editing && <ResizeHandles target={ref} item={item} onLive={setLive} widthless={!!outer} />;

  if (item.kind === "spacer")
    return (
      <div ref={ref as React.RefObject<HTMLDivElement>} className={`spacer ${cls}`} style={style} aria-hidden={!editing} {...edit}>
        {editing && (
          <>
            <div className="spacer-label" draggable onDragStart={(e) => startItemDrag(e, item.id)} onDragEnd={endDrag}>
              ⠿ SPACER
            </div>
            {tools}
            {handles}
          </>
        )}
      </div>
    );

  if (isStack(item)) return <StackView ref={ref} item={item} tab={tab} at={{ tab, group, index }} style={style} cls={cls} edit={edit} tools={tools} handles={handles} />;
  if (item.kind === "group") return <GroupView ref={ref} item={item} tab={tab} style={style} cls={cls} edit={edit} tools={tools} handles={handles} />;

  return <PanelView ref={ref} item={item} style={style} cls={cls} edit={edit} tools={tools} handles={handles} />;
}

interface ViewProps {
  ref: React.RefObject<HTMLElement | null>;
  style: CSSProperties;
  cls: string;
  edit: Record<string, unknown>;
  tools: ReactNode;
  handles: ReactNode;
}

function PanelView({ ref, item, style, cls, edit, tools, handles }: ViewProps & { item: PanelItem }) {
  const editing = useUi((s) => s.editing);
  const def = panelType(item.type);
  const title = titleOf(item);
  return (
    <section ref={ref as React.RefObject<HTMLElement>} className={`panel ${hazardOf(item) ? "hazard-edge" : ""} ${item.height ? "fixed-height" : ""} ${cls}`} style={style} aria-label={title} data-item={item.id} {...edit}>
      <span className="rivet tl" />
      <span className="rivet tr" />
      <span className="rivet bl" />
      <span className="rivet br" />
      <h2 className={`plate ${editing ? "grab" : ""}`} draggable={editing} onDragStart={editing ? (e) => startItemDrag(e, item.id) : undefined} onDragEnd={endDrag} title={editing ? "Drag to move (Ctrl: copy). Click the panel to select it." : undefined}>
        {editing && <span aria-hidden>⠿ </span>}
        {title}
      </h2>
      {tools}
      <div className="panel-body">
        <ItemChrome.Provider value={true}>{def ? def.render(item) : <div className="screen amber">UNKNOWN PANEL TYPE "{item.type}" (FROM A NEWER VERSION?)</div>}</ItemChrome.Provider>
      </div>
      {handles}
    </section>
  );
}

function GroupView({ ref, item, tab, style, cls, edit, tools, handles }: ViewProps & { item: GroupItem; tab: string }) {
  const editing = useUi((s) => s.editing);
  const [over, setOver] = useState(false);
  const framed = item.frame !== false;
  return (
    <section ref={ref as React.RefObject<HTMLElement>} className={`group ${framed ? "framed" : ""} ${cls}`} style={style} aria-label={item.title || "Group"} data-item={item.id} {...edit}>
      {(framed || editing) && (
        <h2 className={`plate group-plate ${editing ? "grab" : ""}`} draggable={editing} onDragStart={editing ? (e) => startItemDrag(e, item.id) : undefined} onDragEnd={endDrag}>
          {editing && <span aria-hidden>⠿ </span>}
          {item.title || (editing ? "GROUP" : "")}
        </h2>
      )}
      {tools}
      <div
        className={`grid group-grid ${over ? "drop-into" : ""}`}
        style={item.height ? { height: "100%", overflow: "auto" } : undefined}
        onDragOver={
          editing
            ? (e) => {
                if (!isDrag(e) || dragging.id === item.id) return;
                if (e.target !== e.currentTarget) return; // over a child: the child decides
                e.preventDefault();
                e.stopPropagation();
                setOver(true);
              }
            : undefined
        }
        onDragLeave={editing ? () => setOver(false) : undefined}
        onDrop={
          editing
            ? (e) => {
                setOver(false);
                if (e.target !== e.currentTarget) return;
                dropAt(e, { tab, group: item.id });
              }
            : undefined
        }
      >
        <ItemList items={item.items} tab={tab} group={item.id} outer={null} />
        {editing && <DropTail tab={tab} group={item.id} empty={item.items.length === 0} />}
      </div>
      {handles}
    </section>
  );
}

/** Items one above the other in a column, as wide as the stack. No frame: it reads as panels stacked in the grid. */
function StackView({ ref, item, tab, at, style, cls, edit, tools, handles }: ViewProps & { item: GroupItem; tab: string; at: Outer }) {
  const editing = useUi((s) => s.editing);
  return (
    <div ref={ref as React.RefObject<HTMLDivElement>} className={`stack ${cls}`} style={style} data-item={item.id} {...edit}>
      {editing && (
        <>
          <div className="stack-label" draggable onDragStart={(e) => startItemDrag(e, item.id)} onDragEnd={endDrag} title="Drag to move the whole stack">
            ⠿ STACK
          </div>
          {tools}
        </>
      )}
      <ItemList items={item.items} tab={tab} group={item.id} outer={at} />
      {handles}
    </div>
  );
}

// ---------- tools ----------

function ItemTools({ item, span, height }: { item: Item; span: number; height?: number }) {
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
          const f = findItem(currentTabs(), item.id);
          if (f) editTabs((t) => insertItem(t, cloneItem(f.item), { tab: f.tab.id, group: f.parent?.id ?? null, index: f.index + 1 }));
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
          editTabs((t) => removeItem(t, item.id));
        }}
        title="Delete (Ctrl+Z undoes)"
        aria-label={`Delete ${name}`}
      >
        ✕
      </button>
    </div>
  );
}

/**
 * Drag the right edge to change the width (snaps to columns), the bottom edge to set a height (snaps to 10 px),
 * or the corner for both. Double-click the bottom edge to go back to "as tall as the content".
 */
function ResizeHandles({ target, item, onLive, widthless }: { target: React.RefObject<HTMLElement | null>; item: Item; onLive: (v: { span: number; height?: number } | null) => void; widthless?: boolean }) {
  const start = (e: React.PointerEvent, w: boolean, h: boolean) => {
    const el = target.current;
    const grid = el?.parentElement;
    if (!el || !grid) return;
    e.preventDefault();
    e.stopPropagation();
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(grid);
    const gap = parseFloat(cs.columnGap) || 12;
    const col = (grid.clientWidth - parseFloat(cs.paddingLeft || "0") - parseFloat(cs.paddingRight || "0") - gap * (MAX_SPAN - 1)) / MAX_SPAN;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let cur = { span: item.span, height: item.height };
    const move = (ev: PointerEvent) => {
      const span = w ? clampSpan((r.width + ev.clientX - x0 + gap) / (col + gap)) : item.span;
      const height = h ? clampHeight(Math.round((r.height + ev.clientY - y0) / 10) * 10) : item.height;
      cur = { span, height };
      onLive(cur);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      onLive(null);
      if (cur.span !== item.span || cur.height !== item.height) editTabs((t) => updateItem(t, item.id, { span: cur.span, height: cur.height }));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const auto = () => item.height !== undefined && editTabs((t) => updateItem(t, item.id, { height: undefined }));
  return (
    <>
      {!widthless && <span className="rz rz-e" onPointerDown={(e) => start(e, true, false)} title="Drag to change the width" aria-hidden />}
      <span className="rz rz-s" onPointerDown={(e) => start(e, false, true)} onDoubleClick={auto} title="Drag to set a height; double-click for automatic" aria-hidden />
      {!widthless && <span className="rz rz-se" onPointerDown={(e) => start(e, true, true)} onDoubleClick={auto} title="Drag to resize" aria-hidden />}
    </>
  );
}
