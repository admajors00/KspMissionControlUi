import { ReactNode, useMemo, useRef, useState } from "react";
import {
  CUSTOM_PREFIX,
  CustomPanel,
  StationLayout,
  addCustom,
  hidePanel,
  movePanel,
  newPanelId,
  removeCustom,
  replaceLayouts,
  resetAllLayouts,
  resetStation,
  resizePanel,
  restorePanel,
  sanitizeLayouts,
  setDataOverride,
  setEditing,
  shiftPanel,
  updateCustom,
  updateStation,
  useLayout,
} from "../state/layout";
import { CameraFeed } from "./camera";
import { Panel, PushButton } from "./components";
import { DataFields, DataPanelEditor, newField } from "./datapanel";
import { EditorRequest, GridContext, GridCtx } from "./gridContext";

const EMPTY: StationLayout = {};

/**
 * The 12-column console grid, with the operator's saved layout applied: panel order, width, hidden panels,
 * edited data panels and added panels. With nothing saved it renders the console exactly as shipped.
 */
export function StationGrid(props: { station: string; children: ReactNode }) {
  const { station } = props;
  const layout = useLayout((s) => s.stations[station]) ?? EMPTY;
  const editing = useLayout((s) => s.editing);
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef<string | null>(null);
  const [editor, setEditor] = useState<EditorRequest | null>(null);

  /** Panel keys in page (default) order, read from the DOM so consoles don't have to register panels. */
  const domKeys = () => [...(ref.current?.querySelectorAll(":scope > [data-panel-key]") ?? [])].map((el) => (el as HTMLElement).dataset.panelKey!);

  const ctx = useMemo<GridCtx>(
    () => ({
      station,
      editing,
      layout,
      move: (key, target) => updateStation(station, (l) => movePanel(l, domKeys(), key, target)),
      shift: (key, d) => updateStation(station, (l) => shiftPanel(l, domKeys(), key, d)),
      resize: (key, span) => updateStation(station, (l) => resizePanel(l, key, span)),
      hide: (key) => {
        if (key.startsWith(CUSTOM_PREFIX) && !confirm("Delete this panel?")) return;
        updateStation(station, (l) => hidePanel(l, key));
      },
      openEditor: setEditor,
      dragging,
    }),
    [station, editing, layout],
  );

  const addPanel = (kind: "data" | "chart" | "camera") => {
    const p: CustomPanel = {
      id: newPanelId(),
      kind: kind === "camera" ? "camera" : "data",
      title: kind === "camera" ? "CAMERA" : kind === "chart" ? "STRIP CHART" : "DATA",
      span: 4,
      fields: kind === "camera" ? [] : [newField(kind === "chart" ? "chart" : "seg")],
    };
    updateStation(station, (l) => addCustom(l, p));
    if (p.kind === "data") setEditor({ key: CUSTOM_PREFIX + p.id, kind: "custom", spec: { title: p.title, fields: p.fields } });
  };

  const closeEditor = () => setEditor(null);

  return (
    <GridContext.Provider value={ctx}>
      <div className={`grid ${editing ? "grid-editing" : ""}`} ref={ref}>
        {editing && <EditBar station={station} layout={layout} onAdd={addPanel} />}
        {props.children}
        {(layout.custom ?? []).map((c) =>
          c.kind === "camera" ? (
            <Panel key={c.id} id={CUSTOM_PREFIX + c.id} title={c.title} className={`span-${c.span}`} hazard={c.hazard}>
              <CameraFeed id={`custom-${c.id}`} />
            </Panel>
          ) : (
            <Panel
              key={c.id}
              id={CUSTOM_PREFIX + c.id}
              title={c.title}
              className={`span-${c.span}`}
              hazard={c.hazard}
              onEdit={() => setEditor({ key: CUSTOM_PREFIX + c.id, kind: "custom", spec: { title: c.title, fields: c.fields } })}
            >
              <DataFields fields={c.fields} />
            </Panel>
          ),
        )}
      </div>
      {editor && (
        <GridContext.Provider value={null}>
        <DataPanelEditor
          initial={editor.spec}
          isCustom={editor.kind === "custom"}
          onCancel={closeEditor}
          onSave={(spec) => {
            if (editor.kind === "custom") updateStation(station, (l) => updateCustom(l, editor.key.slice(CUSTOM_PREFIX.length), spec));
            else updateStation(station, (l) => setDataOverride(l, editor.key, spec));
            closeEditor();
          }}
          onReset={
            editor.kind === "builtin"
              ? () => {
                  updateStation(station, (l) => setDataOverride(l, editor.key, undefined));
                  closeEditor();
                }
              : undefined
          }
          onDelete={
            editor.kind === "custom"
              ? () => {
                  updateStation(station, (l) => removeCustom(l, editor.key.slice(CUSTOM_PREFIX.length)));
                  closeEditor();
                }
              : undefined
          }
        />
        </GridContext.Provider>
      )}
    </GridContext.Provider>
  );
}

function EditBar(props: { station: string; layout: StationLayout; onAdd: (k: "data" | "chart" | "camera") => void }) {
  const { station, layout } = props;
  const [io, setIo] = useState(false);
  const hidden = layout.hidden ?? [];
  const changed = Object.keys(layout).length > 0;
  return (
    <div className="edit-bar span-12" role="region" aria-label="Layout editor">
      <div className="edit-bar-row">
        <strong>LAYOUT EDIT — {station.toUpperCase()}</strong>
        <span className="dim">DRAG A NAMEPLATE ONTO ANOTHER PANEL TO MOVE IT · ◀ ▶ MOVE · − + WIDTH · ✎ FIELDS · ✕ HIDE</span>
      </div>
      <div className="edit-bar-row">
        <PushButton label="+ DATA PANEL" onPress={() => props.onAdd("data")} />
        <PushButton label="+ STRIP CHART" onPress={() => props.onAdd("chart")} />
        <PushButton label="+ CAMERA" onPress={() => props.onAdd("camera")} />
        <span className="edit-sep" />
        <PushButton
          label="RESET STATION"
          disabled={!changed}
          onPress={() => {
            if (confirm(`Restore the default ${station.toUpperCase()} layout? Your changes to this station will be lost.`)) resetStation(station);
          }}
        />
        <PushButton label="EXPORT / IMPORT" onPress={() => setIo(true)} />
        <PushButton label="DONE" face="amber" onPress={() => setEditing(false)} />
      </div>
      {hidden.length > 0 && (
        <div className="edit-bar-row">
          <span className="dim">HIDDEN:</span>
          {hidden.map((k) => (
            <button key={k} className="chip" onClick={() => updateStation(station, (l) => restorePanel(l, k))} title="Show this panel again">
              ↺ {layout.data?.[k]?.title ?? k}
            </button>
          ))}
        </div>
      )}
      {io && (
        <GridContext.Provider value={null}>
          <ImportExport onClose={() => setIo(false)} />
        </GridContext.Provider>
      )}
    </div>
  );
}

function ImportExport({ onClose }: { onClose: () => void }) {
  const stations = useLayout((s) => s.stations);
  const [text, setText] = useState(() => JSON.stringify(stations, null, 2));
  const [err, setErr] = useState("");
  return (
    <div className="modal-scrim" role="dialog" aria-modal="true" aria-label="Export or import layout" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="modal wide">
        <Panel title="LAYOUT EXPORT / IMPORT" hazard>
          <p className="dim" style={{ margin: 0, fontSize: 12 }}>
            COPY THIS JSON TO BACK UP OR SHARE YOUR CONSOLE LAYOUT. PASTE A LAYOUT AND APPLY TO LOAD IT. {"{}"} IS THE DEFAULT LAYOUT.
          </p>
          <textarea className="layout-json" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label="Layout JSON" />
          {err && <div className="screen amber">{err}</div>}
          <div className="row">
            <PushButton label="COPY" onPress={() => navigator.clipboard?.writeText(text)} />
            <PushButton
              label="RESET ALL STATIONS"
              face="red"
              onPress={() => {
                if (confirm("Restore the default layout on every station?")) {
                  resetAllLayouts();
                  onClose();
                }
              }}
            />
            <PushButton label="CANCEL" onPress={onClose} />
            <button
              className="pb amber-face"
              onClick={() => {
                try {
                  replaceLayouts(sanitizeLayouts(JSON.parse(text)));
                  onClose();
                } catch (e) {
                  setErr(`INVALID LAYOUT: ${(e as Error).message}`);
                }
              }}
            >
              <span className="pip" />
              APPLY
            </button>
          </div>
        </Panel>
      </div>
    </div>
  );
}
