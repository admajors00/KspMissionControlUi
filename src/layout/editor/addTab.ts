import { addTab } from "../../../shared/config/model";
import type { LayoutStore } from "../../core/layout/LayoutStore";

/** "+ TAB" in the tab bar. */
export function addTabInteractive(layout: LayoutStore) {
  const name = prompt("Name of the new tab?", "NEW TAB")?.trim();
  if (!name) return;
  let id = "";
  layout.edit((t) => {
    const r = addTab(t, name);
    id = r.id;
    return r.tabs;
  });
  if (id) location.hash = `/${id}`;
}
