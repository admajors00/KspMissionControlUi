import { createContext, useContext } from "react";
import { DataPanelSpec, StationLayout } from "../state/layout";

export interface EditorRequest {
  key: string;
  kind: "builtin" | "custom";
  spec: DataPanelSpec;
  /** Built-in panels: the shipped fields, for "reset to default". */
  defaults?: DataPanelSpec;
}

/** Provided by StationGrid to the panels inside it; absent elsewhere (e.g. the #/kit style sheet). */
export interface GridCtx {
  station: string;
  editing: boolean;
  layout: StationLayout;
  move(key: string, target: string): void;
  shift(key: string, delta: -1 | 1): void;
  resize(key: string, span: number): void;
  hide(key: string): void;
  openEditor(req: EditorRequest): void;
  /** Key of the panel being dragged. */
  dragging: { current: string | null };
}

export const GridContext = createContext<GridCtx | null>(null);

export function useGrid(): GridCtx | null {
  return useContext(GridContext);
}
