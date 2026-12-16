import { create } from "zustand";
import type { Dest } from "../../shared/config/model";

/** Which layout-editor dialog is open (one at a time). */
export type EditorDialog =
  | { kind: "settings"; id: string }
  | { kind: "palette"; dest: Dest }
  | { kind: "sendTo"; id: string }
  | { kind: "tab"; id: string }
  | { kind: "roles" }
  | { kind: "io" }
  | null;

export const useEditorDialog = create<{ dialog: EditorDialog }>(() => ({ dialog: null }));

export const openSettings = (id: string) => useEditorDialog.setState({ dialog: { kind: "settings", id } });
export const openPalette = (dest: Dest) => useEditorDialog.setState({ dialog: { kind: "palette", dest } });
export const openSendTo = (id: string) => useEditorDialog.setState({ dialog: { kind: "sendTo", id } });
export const openTabDialog = (id: string) => useEditorDialog.setState({ dialog: { kind: "tab", id } });
export const openRoles = () => useEditorDialog.setState({ dialog: { kind: "roles" } });
export const openImportExport = () => useEditorDialog.setState({ dialog: { kind: "io" } });
export const closeDialog = () => useEditorDialog.setState({ dialog: null });
