import { useCallback } from "react";
import { create } from "zustand";
import { type BoardLayout, EMPTY_LAYOUT } from "../parts/folders";

/**
 * Each operator's switchboard folders, per board and per craft (part labels only mean something on one craft),
 * kept in this browser's localStorage.
 */

const PREFIX = "mc.sb.layout.";
const keyOf = (board: string, craft: string) => `${PREFIX}${board}.${craft || "?"}`;

function load(key: string): BoardLayout {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return EMPTY_LAYOUT;
    const v = JSON.parse(raw) as Partial<BoardLayout>;
    return {
      sort: v.sort === "name" || v.sort === "level" ? v.sort : "vessel",
      folders: Array.isArray(v.folders) ? v.folders.filter((f) => f && typeof f.id === "string" && typeof f.name === "string") : [],
      assign: v.assign && typeof v.assign === "object" ? v.assign : {},
      collapsed: v.collapsed && typeof v.collapsed === "object" ? v.collapsed : {},
    };
  } catch {
    return EMPTY_LAYOUT;
  }
}

const useLayouts = create<{ byKey: Record<string, BoardLayout> }>(() => ({ byKey: {} }));

export function useBoardLayout(board: string, craft: string): [BoardLayout, (edit: (l: BoardLayout) => BoardLayout) => void] {
  const key = keyOf(board, craft);
  const layout = useLayouts((s) => s.byKey[key]) ?? cached(key);
  const update = useCallback(
    (edit: (l: BoardLayout) => BoardLayout) => {
      const next = edit(useLayouts.getState().byKey[key] ?? cached(key));
      useLayouts.setState((s) => ({ byKey: { ...s.byKey, [key]: next } }));
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* storage full or blocked: the layout still works for this visit */
      }
    },
    [key],
  );
  return [layout, update];
}

/** One parsed object per key, so a selector that falls back to it returns the same reference every render. */
const parsed = new Map<string, BoardLayout>();
function cached(key: string): BoardLayout {
  let l = parsed.get(key);
  if (!l) parsed.set(key, (l = load(key)));
  return l;
}
