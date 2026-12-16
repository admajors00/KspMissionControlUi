import { useEffect } from "react";
import { useLayout } from "../../app/hooks";
import { closeDialog, useEditorDialog } from "../editorState";
import { ImportExport } from "./ImportExport";
import { ItemSettings } from "./ItemSettings";
import { Palette } from "./Palette";
import { RolesDialog } from "./RolesDialog";
import { SendTo } from "./SendTo";
import { TabSettings } from "./TabSettings";

/** All layout-editor dialogs; mounted once by the app. */
export function EditorDialogs() {
  const d = useEditorDialog((s) => s.dialog);
  const editing = useLayout((s) => s.editing);
  useEffect(() => {
    if (!editing) closeDialog();
  }, [editing]);
  if (!d) return null;
  switch (d.kind) {
    case "palette":
      return <Palette dest={d.dest} />;
    case "settings":
      return <ItemSettings id={d.id} />;
    case "sendTo":
      return <SendTo id={d.id} />;
    case "tab":
      return <TabSettings id={d.id} />;
    case "roles":
      return <RolesDialog />;
    case "io":
      return <ImportExport />;
  }
}
