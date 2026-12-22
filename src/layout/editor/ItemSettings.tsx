import { useState } from "react";
import { clampHeight, clampSpan, findItem, type Item, type ItemPatch, type PanelItem, updateItem } from "../../../shared/config/model";
import { type ModuleSpec, sameModules, withModules, withoutModules } from "../../core/layout/modules";
import { useServices, useTabs } from "../../app/hooks";
import { PushButton } from "../../ui/components";
import { closeDialog } from "../editorState";
import { ModuleListEditor } from "../modules/ModuleListEditor";
import { panelType, titleOf } from "../registry";
import { EditorDialog } from "./EditorDialog";

/** Title, size and frame of an item, and its type's own settings. */
export function ItemSettings({ id }: { id: string }) {
  const { layout } = useServices();
  const tabs = useTabs();
  const found = findItem(tabs, id);
  const [draft, setDraft] = useState<Item | null>(() => (found ? structuredClone(found.item) : null));
  const [fields, setFields] = useState(false);
  const def = draft?.kind === "panel" ? panelType(draft.type) : undefined;
  // The module list as opened (or as RESET left it), so APPLY saves a list only when it was changed.
  const [base, setBase] = useState<ModuleSpec[] | null>(() => (draft?.kind === "panel" ? (def?.modulesOf?.(draft) ?? null) : null));
  const [mods, setMods] = useState(base);
  if (!found || !draft) return null;
  const set = (p: ItemPatch) => setDraft((d) => ({ ...d!, ...p }) as Item);
  const apply = () => {
    const { span, height, title, hazard, frame, layout: arrange } = draft as Item & ItemPatch;
    let config = (draft as Item & ItemPatch).config;
    if (mods && base && !sameModules(mods, base)) config = withModules(config, mods);
    layout.edit((t) => updateItem(t, id, { span, height, title, hazard, frame, layout: arrange, config }));
    closeDialog();
  };
  const resetModules = () => {
    if (draft.kind !== "panel" || !def?.modulesOf) return;
    const next = { ...draft, config: withoutModules(draft.config) };
    const preset = def.modulesOf(next);
    setDraft(next);
    setBase(preset);
    setMods(preset);
  };

  if (fields && draft.kind === "panel" && def?.editor)
    return (
      <def.editor.Dialog
        item={draft}
        title={titleOf(draft)}
        onCancel={() => setFields(false)}
        onSave={(next) => {
          setDraft({ ...draft, title: next.title, config: { ...draft.config, ...next.config } });
          setFields(false);
        }}
      />
    );

  const kindName = draft.kind === "panel" ? (def?.title ?? draft.type) : draft.kind === "group" && draft.layout === "stack" ? "STACK" : draft.kind.toUpperCase();
  return (
    <EditorDialog title={`SETTINGS — ${kindName}`} wide={draft.kind === "panel" && !!(def?.Settings || mods)}>
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        {draft.kind !== "spacer" && (
          <label className="field">
            TITLE
            <input value={draft.title ?? ""} placeholder={draft.kind === "panel" ? titleOf({ ...draft, title: undefined }) : "GROUP"} onChange={(e) => set({ title: e.target.value.toUpperCase() || undefined })} maxLength={80} />
          </label>
        )}
        <div className="row">
          <label className="field">
            WIDTH: {draft.span} OF 12 COLUMNS
            <input type="range" min={1} max={12} value={draft.span} onChange={(e) => set({ span: clampSpan(Number(e.target.value)) })} />
          </label>
          <label className="field">
            HEIGHT (PX)
            <span className="row" style={{ alignItems: "center" }}>
              <input type="number" min={40} max={2000} step={10} value={draft.height ?? ""} placeholder="AUTO" onChange={(e) => set({ height: e.target.value ? clampHeight(Number(e.target.value)) : undefined })} />
              <button type="button" className="chip" onClick={() => set({ height: undefined })}>
                AUTO
              </button>
            </span>
          </label>
        </div>
        {draft.kind === "panel" && (
          <label className="field">
            HAZARD STRIPE
            <select value={draft.hazard === undefined ? "" : draft.hazard ? "on" : "off"} onChange={(e) => set({ hazard: e.target.value === "" ? undefined : e.target.value === "on" })}>
              <option value="">TYPE DEFAULT ({def?.hazard ? "ON" : "OFF"})</option>
              <option value="on">ON</option>
              <option value="off">OFF</option>
            </select>
          </label>
        )}
        {draft.kind === "group" && (
          <label className="field">
            ARRANGE ITEMS
            <select value={draft.layout ?? "grid"} onChange={(e) => set(e.target.value === "stack" ? { layout: "stack", frame: false } : { layout: "grid" })}>
              <option value="grid">SIDE BY SIDE (ITS OWN 12-COLUMN GRID)</option>
              <option value="stack">ONE ABOVE THE OTHER (STACK)</option>
            </select>
          </label>
        )}
        {draft.kind === "group" && draft.layout !== "stack" && (
          <label className="field sw-check">
            <input type="checkbox" checked={draft.frame !== false} onChange={(e) => set({ frame: e.target.checked })} />
            DRAW A FRAME AND TITLE AROUND THE GROUP
          </label>
        )}
        {mods && (
          <fieldset className="mod-fieldset">
            <legend>MODULES</legend>
            <ModuleListEditor modules={mods} itemId={draft.id} onChange={setMods} />
            <div className="row mod-reset">
              <PushButton label="RESET MODULES TO PRESET" onPress={resetModules} disabled={!(draft.kind === "panel" && Array.isArray(draft.config?.modules)) && sameModules(mods, base ?? [])} />
            </div>
          </fieldset>
        )}
        {def?.editor && <PushButton label={def.editor.label} face="amber" onPress={() => setFields(true)} />}
        {draft.kind === "panel" && def?.Settings && <def.Settings item={draft} setConfig={(p) => setDraft((d) => ({ ...(d as PanelItem), config: { ...(d as PanelItem).config, ...p } }))} />}
        {def?.settingsNote && (
          <p className="dim" style={{ fontSize: 11, margin: 0 }}>
            {def.settingsNote}
          </p>
        )}
        <div className="row">
          <PushButton label="CANCEL" onPress={closeDialog} />
          <button className="pb amber-face" type="submit">
            <span className="pip" />
            APPLY
          </button>
        </div>
      </form>
    </EditorDialog>
  );
}
