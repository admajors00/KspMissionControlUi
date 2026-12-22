import { useState } from "react";
import { addModule, type ModuleSpec, moveModule, removeModule, updateModule } from "../../core/layout/modules";
import { CATEGORIES } from "../../app/panel";
import { SourcesContext } from "../../app/sources";
import { MODULE_TYPES, moduleType, SOURCES } from "../registry";

/**
 * A panel's modules in its settings dialog: reorder, retitle, remove, open one to change its settings, add new ones.
 * Edits go to `onChange`; the dialog saves them on APPLY.
 */
export function ModuleListEditor({ modules, itemId, onChange }: { modules: ModuleSpec[]; itemId: string; onChange: (next: ModuleSpec[]) => void }) {
  // A panel of one module opens it straight away: its settings are the panel's settings.
  const [open, setOpen] = useState<string | null>(() => (modules.length === 1 && moduleType(modules[0].kind)?.Settings ? modules[0].id : null));
  const [adding, setAdding] = useState("");
  const add = () => {
    const def = moduleType(adding);
    if (!def) return;
    const { mods, id } = addModule(modules, adding, def.defaultConfig?.());
    onChange(mods);
    setOpen(def.Settings ? id : null);
  };
  const picked = moduleType(adding);
  return (
    <SourcesContext.Provider value={SOURCES}>
      <div className="mod-list" role="list" aria-label="Modules">
        {modules.map((m, i) => {
          const def = moduleType(m.kind);
          const isOpen = open === m.id;
          return (
            <div className="mod-row" role="listitem" key={m.id}>
              <div className="mod-main">
                <span className="fe-move">
                  <button type="button" onClick={() => onChange(moveModule(modules, m.id, -1))} disabled={i === 0} aria-label="Move module up">
                    ▲
                  </button>
                  <button type="button" onClick={() => onChange(moveModule(modules, m.id, 1))} disabled={i === modules.length - 1} aria-label="Move module down">
                    ▼
                  </button>
                </span>
                <span className="mod-kind" title={def?.description}>
                  {def?.title ?? `UNKNOWN (${m.kind})`}
                </span>
                <input value={m.title ?? ""} placeholder="NO HEADING" aria-label="Module heading" maxLength={60} onChange={(e) => onChange(updateModule(modules, m.id, { title: e.target.value.toUpperCase() }))} />
                <span className="fe-actions">
                  <button type="button" onClick={() => setOpen(isOpen ? null : m.id)} aria-expanded={isOpen} disabled={!def?.Settings} title={def?.Settings ? "Module settings" : "No settings"}>
                    ⚙
                  </button>
                  <button type="button" className="x" onClick={() => onChange(removeModule(modules, m.id))} aria-label="Remove module">
                    ✕
                  </button>
                </span>
              </div>
              {isOpen && def?.Settings && (
                <div className="mod-settings">
                  <def.Settings module={m} itemId={itemId} setConfig={(patch) => onChange(updateModule(modules, m.id, { config: patch }))} />
                </div>
              )}
            </div>
          );
        })}
        {!modules.length && <div className="dim">NO MODULES: ADD ONE BELOW.</div>}
      </div>
      <div className="mod-add">
        <select value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Module to add">
          <option value="">— MODULE TO ADD —</option>
          {CATEGORIES.map((c) => {
            const defs = [...MODULE_TYPES.values()].filter((d) => d.category === c);
            return (
              defs.length > 0 && (
                <optgroup key={c} label={c}>
                  {defs.map((d) => (
                    <option key={d.kind} value={d.kind}>
                      {d.title}
                    </option>
                  ))}
                </optgroup>
              )
            );
          })}
        </select>
        <button type="button" className="pb" onClick={add} disabled={!picked}>
          <span className="pip" />+ ADD MODULE
        </button>
      </div>
      {picked && <p className="dim mod-hint">{picked.description}</p>}
    </SourcesContext.Provider>
  );
}
