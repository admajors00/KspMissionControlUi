import { useEffect, useRef } from "react";
import { removeItem } from "../../shared/config/model";
import { useKeyboard, useLayout, useServices, useSignal } from "../app/hooks";
import { isTypingTarget } from "../core/lib/dom";

/** Run a key handler for the whole page while `on`. */
function useWindowKeys(handle: (e: KeyboardEvent) => void, on = true) {
  const latest = useRef(handle);
  latest.current = handle;
  useEffect(() => {
    if (!on) return;
    const listener = (e: KeyboardEvent) => latest.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [on]);
}

/** Alt+1..9 opens the nth tab. */
export function useTabKeys(onTab: (index: number) => void) {
  useWindowKeys((e) => {
    if (!e.altKey || !/^[1-9]$/.test(e.key)) return;
    e.preventDefault();
    onTab(Number(e.key) - 1);
  });
}

/** Layout edit: Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y), Delete removes the selection, Esc clears it. */
export function useEditKeys() {
  const { layout } = useServices();
  const editing = useLayout((s) => s.editing);
  useWindowKeys((e) => {
    if (isTypingTarget(e.target)) return;
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y")) {
      e.preventDefault();
      if (key === "y" || e.shiftKey) layout.redo();
      else layout.undo();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      const { selected } = layout.store.getState();
      if (!selected.length) return;
      e.preventDefault();
      layout.edit((t) => selected.reduce(removeItem, t));
      layout.clearSelected();
    } else if (e.key === "Escape") layout.clearSelected();
  }, editing);
}

/** While the keyboard is armed, its keys fly or drive. It safes itself when the uplink or the role's command goes. */
export function useControlKeys() {
  const { keyboard } = useServices();
  const armed = useKeyboard((s) => s.armed);
  const { canCommand } = useSignal();
  useEffect(() => {
    if (armed && !canCommand) keyboard.disarm();
  }, [keyboard, armed, canCommand]);
  useEffect(() => (armed ? keyboard.attach(window) : undefined), [keyboard, armed]);
}
