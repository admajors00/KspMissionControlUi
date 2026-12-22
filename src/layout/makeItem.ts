import { type Item, newId } from "../../shared/config/model";
import { moduleType, panelType } from "./registry";

/** A new item of a panel type, or "spacer" / "group". */
export function makeItem(type: string): Item {
  if (type === "spacer") return { id: newId("s"), kind: "spacer", span: 2, height: 120 };
  if (type === "group") return { id: newId("g"), kind: "group", span: 12, title: "GROUP", frame: true, items: [] };
  const def = panelType(type);
  return { id: newId("p"), kind: "panel", type, span: def?.span ?? 4 };
}

/** Should a just-placed panel open its settings? When it's empty, or is one module with settings (a note, a switchboard). */
export function wantsSetup(item: Item): boolean {
  if (item.kind !== "panel") return false;
  const mods = panelType(item.type)?.modulesOf(item) ?? [];
  return mods.length === 0 || (mods.length === 1 && !!moduleType(mods[0].kind)?.Settings);
}
