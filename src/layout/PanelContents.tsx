import { useMemo } from "react";
import type { PanelItem } from "../../shared/config/model";
import { Gates } from "./gates";
import { ModuleStack } from "./modules/ModuleStack";
import { panelType } from "./registry";

/** What goes inside a panel's frame: its modules, or (for a panel type not yet made of modules) its own component. */
export function PanelContents({ item }: { item: PanelItem }) {
  const def = panelType(item.type);
  const modules = useMemo(() => def?.modulesOf?.(item), [def, item]);
  if (modules) return <ModuleStack modules={modules} itemId={item.id} />;
  if (def?.Render)
    return (
      <Gates requires={def.requires}>
        <def.Render item={item} />
      </Gates>
    );
  return <div className="screen amber">UNKNOWN PANEL TYPE "{item.type}" (FROM A NEWER VERSION?)</div>;
}
