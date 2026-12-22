import { useMemo } from "react";
import type { PanelItem } from "../../shared/config/model";
import { ModuleStack } from "./modules/ModuleStack";
import { panelType } from "./registry";

/** What goes inside a panel's frame: its modules. */
export function PanelContents({ item }: { item: PanelItem }) {
  const def = panelType(item.type);
  const modules = useMemo(() => def?.modulesOf(item), [def, item]);
  if (!modules) return <div className="screen amber">UNKNOWN PANEL TYPE "{item.type}" (FROM A NEWER VERSION?)</div>;
  return <ModuleStack modules={modules} itemId={item.id} />;
}
