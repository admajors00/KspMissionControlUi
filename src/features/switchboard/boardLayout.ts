import { useCallback } from "react";
import { useStore } from "zustand";
import { useService } from "../../app/hooks";
import { defineService } from "../../app/services";
import { savedSettings, type SavedSettings } from "../../core/lib/storage";
import { type BoardLayout, EMPTY_LAYOUT } from "./folders";

export type EditLayout = (edit: (l: BoardLayout) => BoardLayout) => void;

const keyOf = (board: string, craft: string) => `mc.sb.layout.${board}.${craft || "?"}`;

function parse(raw: unknown): BoardLayout {
  const v = raw as Partial<BoardLayout> | null | undefined;
  if (!v || typeof v !== "object") return EMPTY_LAYOUT;
  return {
    sort: v.sort === "name" || v.sort === "level" ? v.sort : "vessel",
    folders: Array.isArray(v.folders) ? v.folders.filter((f) => f && typeof f.id === "string" && typeof f.name === "string") : [],
    assign: v.assign && typeof v.assign === "object" ? v.assign : {},
    collapsed: v.collapsed && typeof v.collapsed === "object" ? v.collapsed : {},
  };
}

/**
 * Each operator's switchboard folders, per board and per craft (part labels only mean something on one craft), kept
 * in this browser. One saved object per board and craft, shared by every panel showing it.
 */
export const boardLayouts = defineService(({ storage }) => {
  const saved = new Map<string, SavedSettings<BoardLayout>>();
  return (board: string, craft: string): SavedSettings<BoardLayout> => {
    const key = keyOf(board, craft);
    let l = saved.get(key);
    if (!l) saved.set(key, (l = savedSettings(storage, key, parse)));
    return l;
  };
});

export function useBoardLayout(board: string, craft: string): [BoardLayout, EditLayout] {
  const saved = useService(boardLayouts)(board, craft);
  const edit = useCallback<EditLayout>((fn) => saved.set(fn(saved.get())), [saved]);
  return [useStore(saved.store), edit];
}
