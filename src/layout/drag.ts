import type { DragEvent } from "react";
import { cloneItem, type Dest, findItem, insertItem, type Item, moveItem, moveVertically, placeVertically, type TabDef } from "../../shared/config/model";
import type { LayoutStore } from "../core/layout/LayoutStore";
import { openSettings } from "./editorState";
import { makeItem } from "./makeItem";
import { panelType } from "./registry";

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

/** Is it a panel (moved, or new from the palette) that's being dragged? */
export const isPanelDrag = (e: DragEvent) => e.dataTransfer.types.includes(MIME_ITEM) || e.dataTransfer.types.includes(MIME_NEW);

/** The two ways a drop puts something in the layout. */
interface Placement {
  insert: (tabs: TabDef[], item: Item) => TabDef[];
  move: (tabs: TabDef[], id: string) => TabDef[];
}

/** Put what is being dragged where `place` says. Ctrl/Alt/Meta copies an existing item instead of moving it. */
function drop(layout: LayoutStore, e: DragEvent, place: Placement) {
  e.preventDefault();
  e.stopPropagation();
  const id = e.dataTransfer.getData(MIME_ITEM) || dragging.id;
  const type = e.dataTransfer.getData(MIME_NEW) || dragging.newType;
  endDrag();
  if (type) {
    const item = makeItem(type);
    layout.edit((t) => place.insert(t, item));
    if (item.kind === "panel" && panelType(item.type)?.Settings) openSettings(item.id);
  } else if (id && (e.ctrlKey || e.altKey || e.metaKey)) {
    const f = findItem(layout.tabs(), id);
    if (f) layout.edit((t) => place.insert(t, cloneItem(f.item)));
  } else if (id) layout.edit((t) => place.move(t, id));
}

/** Drop at a place in a tab or group. */
export function dropAt(layout: LayoutStore, e: DragEvent, dest: Dest) {
  drop(layout, e, { insert: (t, item) => insertItem(t, item, dest), move: (t, id) => moveItem(t, id, dest) });
}

/** Drop above or below an item (stacking them). */
export function dropVertical(layout: LayoutStore, e: DragEvent, target: string, side: "above" | "below") {
  drop(layout, e, {
    insert: (t, item) => placeVertically(t, item, target, side),
    move: (t, id) => (id === target ? t : moveVertically(t, id, target, side)),
  });
}

export type DropPos = "before" | "after" | "above" | "below" | null;

/** Which part of an item the pointer is over: top/bottom quarter = above/below, else the left/right half. */
export function dropZone(e: DragEvent): DropPos {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const y = (e.clientY - r.top) / Math.max(1, r.height);
  // ~70 px bands, but at least 18 % and at most 30 % of the height, so short and tall items both work
  const edge = Math.max(0.18, Math.min(0.3, 70 / Math.max(1, r.height)));
  if (y < edge) return "above";
  if (y > 1 - edge) return "below";
  return e.clientX < r.left + r.width / 2 ? "before" : "after";
}
