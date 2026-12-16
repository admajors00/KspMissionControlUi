import type { ReactNode } from "react";
import { Modal } from "../../ui/components";
import { closeDialog } from "../editorState";

/** The frame of every layout-editor dialog: Esc and a click outside close it. */
export function EditorDialog(props: { title: string; wide?: boolean; children: ReactNode }) {
  return <Modal {...props} dismissable onClose={closeDialog} />;
}
