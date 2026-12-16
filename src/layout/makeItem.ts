import { type Item, newId } from "../../shared/config/model";
import { panelType } from "./registry";

/** A new item of a panel type, or "spacer" / "group". */
export function makeItem(type: string): Item {
  if (type === "spacer") return { id: newId("s"), kind: "spacer", span: 2, height: 120 };
  if (type === "group") return { id: newId("g"), kind: "group", span: 12, title: "GROUP", frame: true, items: [] };
  const def = panelType(type);
  return { id: newId("p"), kind: "panel", type, span: def?.span ?? 4, ...(def?.defaultConfig ? { config: def.defaultConfig() } : {}) };
}
