import { type CSSProperties, type DragEvent, type ReactNode, useRef, useState } from "react";
import { clampSpan, type GroupItem, isStack, type Item, type PanelItem, type TabDef } from "../../shared/config/model";
import { useLayout, useServices } from "../app/hooks";
import { PanelFrame } from "../ui/components";
import { dragging, dropAt, type DropPos, dropVertical, dropZone, endDrag, isPanelDrag, startItemDrag } from "./drag";
import { openPalette } from "./editorState";
import { ItemTools } from "./ItemTools";
import { PanelContents } from "./PanelContents";
import { hazardOf, titleOf } from "./registry";
import { ResizeHandles } from "./ResizeHandles";

/**
 * A tab's console: items on a 12-column grid. In layout edit mode every item gets a toolbar, can be dragged
 * (onto another item's left/right side to go beside it, its top/bottom edge to go above/below it, into a group, or
 * onto a tab in the tab bar), resized from its right and bottom edges, selected (click, shift/ctrl-click for
 * several) and grouped. Items placed above/below each other share a "stack" (an unframed vertical group).
 */
export function TabView({ tab, editBar }: { tab: TabDef; editBar?: ReactNode }) {
  const editing = useLayout((s) => s.editing);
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
  const { layout } = useServices();
  const [over, setOver] = useState(false);
  return (
    <button
      type="button"
      className={`drop-tail ${over ? "over" : ""} ${empty ? "empty" : ""}`}
      style={{ gridColumn: `span ${empty ? 12 : 3}` }}
      onClick={() => openPalette({ tab, group })}
      onDragOver={(e) => {
        if (!isPanelDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        dropAt(layout, e, { tab, group });
      }}
    >
      {empty ? "EMPTY: DRAG PANELS HERE, OR CLICK TO ADD ONE" : "+ ADD PANEL"}
    </button>
  );
}

function ItemView({ item, tab, group, index, outer }: { item: Item; tab: string; group: string | null; index: number; outer: Outer | null }) {
  const { layout } = useServices();
  const editing = useLayout((s) => s.editing);
  const selected = useLayout((s) => s.selected.includes(item.id));
  const ref = useRef<HTMLElement>(null);
  const [drop, setDrop] = useState<DropPos>(null);
  const [live, setLive] = useState<{ span: number; height?: number } | null>(null);

  const span = live?.span ?? item.span;
  const height = live ? live.height : item.height;
  const style: CSSProperties = { gridColumn: `span ${clampSpan(span)}`, ...(height ? { height } : {}) };

  const edit = editing
    ? {
        onDragOver: (e: DragEvent) => {
          if (!isPanelDrag(e) || dragging.id === item.id) return;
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
          if (pos === "above" || pos === "below") return dropVertical(layout, e, item.id, pos);
          // beside an item in a stack = beside the whole stack
          if (outer) return dropAt(layout, e, { tab: outer.tab, group: outer.group, index: pos === "after" ? outer.index + 1 : outer.index });
          dropAt(layout, e, { tab, group, index: pos === "after" ? index + 1 : index });
        },
        onClick: (e: React.MouseEvent) => {
          e.stopPropagation(); // a click inside an item never clears the selection
          if ((e.target as HTMLElement).closest("button, input, select, textarea, a, label")) return;
          layout.toggleSelected(item.id, e.shiftKey || e.ctrlKey || e.metaKey);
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
  const editing = useLayout((s) => s.editing);
  const title = titleOf(item);
  return (
    <PanelFrame ref={ref} hazard={hazardOf(item)} className={`${item.height ? "fixed-height" : ""} ${cls}`} style={style} aria-label={title} data-item={item.id} {...edit}>
      <h2 className={`plate ${editing ? "grab" : ""}`} draggable={editing} onDragStart={editing ? (e) => startItemDrag(e, item.id) : undefined} onDragEnd={endDrag} title={editing ? "Drag to move (Ctrl: copy). Click the panel to select it." : undefined}>
        {editing && <span aria-hidden>⠿ </span>}
        {title}
      </h2>
      {tools}
      <div className="panel-body">
        <PanelContents item={item} />
      </div>
      {handles}
    </PanelFrame>
  );
}

function GroupView({ ref, item, tab, style, cls, edit, tools, handles }: ViewProps & { item: GroupItem; tab: string }) {
  const { layout } = useServices();
  const editing = useLayout((s) => s.editing);
  const [over, setOver] = useState(false);
  const framed = item.frame !== false;
  return (
    <section ref={ref as React.RefObject<HTMLElement>} className={`group ${framed ? "framed" : ""} ${cls}`} style={style} aria-label={item.title || "Group"} data-item={item.id} {...edit}>
      {framed ? (
        <>
          <h2 className={`plate group-plate ${editing ? "grab" : ""}`} draggable={editing} onDragStart={editing ? (e) => startItemDrag(e, item.id) : undefined} onDragEnd={endDrag}>
            {editing && <span aria-hidden>⠿ </span>}
            {item.title}
          </h2>
          {tools}
        </>
      ) : (
        editing && (
          // unframed: the plate and tools lie over the bottom-right corner, so they take no room and don't cover the first row's plates
          <div className="container-bar">
            <h2 className="plate group-plate grab" draggable onDragStart={(e) => startItemDrag(e, item.id)} onDragEnd={endDrag}>
              <span aria-hidden>⠿ </span>
              {item.title || "GROUP"}
            </h2>
            {tools}
          </div>
        )
      )}
      <div
        className={`grid group-grid ${over ? "drop-into" : ""}`}
        style={item.height ? { height: "100%", overflow: "auto" } : undefined}
        onDragOver={
          editing
            ? (e) => {
                if (!isPanelDrag(e) || dragging.id === item.id) return;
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
                dropAt(layout, e, { tab, group: item.id });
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
  const editing = useLayout((s) => s.editing);
  return (
    <div ref={ref as React.RefObject<HTMLDivElement>} className={`stack ${cls}`} style={style} data-item={item.id} {...edit}>
      {editing && (
        // over the bottom-right corner: the top edge holds the first panel's plate and tools
        <div className="container-bar">
          <div className="stack-label" draggable onDragStart={(e) => startItemDrag(e, item.id)} onDragEnd={endDrag} title="Drag to move the whole stack">
            ⠿ STACK
          </div>
          {tools}
        </div>
      )}
      <ItemList items={item.items} tab={tab} group={item.id} outer={at} />
      {handles}
    </div>
  );
}
