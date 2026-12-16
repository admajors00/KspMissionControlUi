import { useEffect, useMemo, useState } from "react";
import { BUILTIN_CONFIG } from "../config/builtin";
import {
  type GroupItem,
  type Item,
  type ItemPatch,
  type PanelItem,
  type TabDef,
  addTab,
  allItems,
  clampHeight,
  clampSpan,
  copyItemToTab,
  duplicateTab,
  findItem,
  groupItems,
  insertItem,
  moveItem,
  moveTab,
  removeTab,
  sanitizeTabs,
  ungroup,
  updateItem,
  updateTab,
} from "../../shared/config/model";
import { BOARDS, OBSERVER, type RoleDef, type SwitchboardKind, roleIdFrom, sanitizeRoles } from "../../shared/ops/roles";
import { CATEGORIES, PANEL_TYPES, type PanelTypeDef, panelType, titleOf } from "../panels/registry";
import { opsSetRoles, useOps, useRoles } from "../state/ops";
import {
  clearSelected,
  currentTabs,
  editTabs,
  followDefault,
  redo,
  resetTab,
  saveAsDefault,
  setEditing,
  undo,
  useTabs,
  useUi,
  whoAmI,
} from "../state/ui";
import type { FieldSpec } from "../state/layout";
import { Panel, PushButton } from "./components";
import { DataPanelEditor } from "./datapanel";
import { closeDialog, openImportExport, openPalette, openRoles, openTabDialog, useEditorDialog } from "./editorState";
import { endDrag, makeItem, startNewDrag } from "./grid";
import { BOARD } from "./switchboard";

// ---------- edit bar ----------

/** Shown at the top of a tab in layout edit mode. */
export function EditBar({ tab }: { tab: TabDef }) {
  const selected = useUi((s) => s.selected);
  const past = useUi((s) => s.past.length);
  const future = useUi((s) => s.future.length);
  const mine = useUi((s) => !!s.mine);
  const baseFrom = useUi((s) => s.baseFrom);
  const local = useGamePc();
  const tabs = useTabs();
  const selItem = selected.length === 1 ? findItem(tabs, selected[0])?.item : undefined;
  const [msg, setMsg] = useState<string | null>(null);
  const add = (type: string) => {
    const item = makeItem(type);
    editTabs((t) => insertItem(t, item, { tab: tab.id }));
  };
  return (
    <div className="edit-bar" role="region" aria-label="Layout editor" style={{ gridColumn: "span 12" }}>
      <div className="edit-bar-row">
        <strong>LAYOUT EDIT — {tab.name}</strong>
        <span className="dim">
          DRAG A NAMEPLATE TO MOVE: ONTO A PANEL'S SIDE = BESIDE IT, ITS TOP / BOTTOM EDGE = ABOVE / BELOW IT, A TAB = SEND THERE (CTRL COPIES) · DRAG RIGHT / BOTTOM EDGES TO RESIZE · CLICK TO SELECT, SHIFT-CLICK FOR MORE
        </span>
      </div>
      <div className="edit-bar-row">
        <PushButton label="+ PANEL" face="amber" onPress={() => openPalette({ tab: tab.id })} title="Pick from every panel type" />
        <PushButton label="+ SPACER" onPress={() => add("spacer")} title="An empty block to make room; resizable" />
        <PushButton label="+ GROUP" onPress={() => add("group")} title="A container: panels inside move and copy together" />
        <PushButton
          label={`GROUP SELECTED${selected.length ? ` (${selected.length})` : ""}`}
          disabled={!selected.length}
          onPress={() => {
            const { tabs: next } = groupItems(currentTabs(), selected);
            editTabs(() => next);
            clearSelected();
          }}
          title="Put the selected items (in the same place) into a new group"
        />
        <PushButton label="UNGROUP" disabled={selItem?.kind !== "group"} onPress={() => (editTabs((t) => ungroup(t, selected[0])), clearSelected())} title="Dissolve the selected group, keeping its items" />
        <span className="edit-sep" />
        <PushButton label="↶ UNDO" disabled={!past} onPress={undo} title="Ctrl+Z" />
        <PushButton label="↷ REDO" disabled={!future} onPress={redo} title="Ctrl+Shift+Z" />
        <PushButton label="DONE" face="amber" onPress={() => setEditing(false)} />
      </div>
      <div className="edit-bar-row">
        <PushButton label="TAB SETTINGS" onPress={() => openTabDialog(tab.id)} title="Name, subtitle, who sees it, duplicate, delete" />
        <PushButton
          label="RESET TAB"
          onPress={() => {
            if (!confirm(`Replace ${tab.name} with the default's version of it?`)) return;
            if (!resetTab(tab.id)) setMsg(`THE DEFAULT HAS NO "${tab.name}" TAB.`);
          }}
        />
        <PushButton label="EXPORT / IMPORT" onPress={openImportExport} />
        <PushButton label="ROLES & PERMISSIONS" onPress={openRoles} />
        <span className="edit-sep" />
        <span className="dim">{mine ? "USING YOUR OWN LAYOUT (THIS BROWSER)" : `FOLLOWING THE PROJECT DEFAULT${baseFrom === "server" ? "" : " (AS BUILT)"}`}</span>
        {mine && (
          <PushButton
            label="USE DEFAULT"
            onPress={() => {
              if (confirm("Drop your own layout and follow the project default? (Undo brings it back.)")) followDefault();
            }}
          />
        )}
        <PushButton
          label="SAVE AS DEFAULT"
          face="red"
          disabled={!local}
          title={local ? "Write this layout to config/default-ui.json: what every browser without its own layout starts from" : "Only a browser on the game PC can change the project default"}
          onPress={async () => {
            if (!confirm("Make this layout the project default (config/default-ui.json)? Everyone following the default gets it on their next load.")) return;
            const err = await saveAsDefault(currentTabs());
            setMsg(err ? `NOT SAVED: ${err}` : "SAVED AS THE PROJECT DEFAULT (config/default-ui.json). COMMIT IT TO KEEP IT IN GIT.");
          }}
        />
      </div>
      {msg && (
        <div className="edit-bar-row">
          <span className="screen amber" style={{ flex: 1, padding: "4px 8px" }}>
            {msg}
          </span>
          <button className="chip" onClick={() => setMsg(null)}>
            OK
          </button>
        </div>
      )}
    </div>
  );
}

/** Is this browser on the game PC? (Ops hub says so, else the dev server's whoami.) */
export function useGamePc(): boolean {
  const opsLocal = useOps((s) => s.local);
  const [local, setLocal] = useState(false);
  useEffect(() => {
    let live = true;
    void whoAmI().then((w) => live && setLocal(w.local));
    return () => {
      live = false;
    };
  }, []);
  return opsLocal || local;
}

// ---------- dialogs ----------

/** All layout-editor dialogs; mounted once by the app. */
export function EditorDialogs() {
  const d = useEditorDialog((s) => s.dialog);
  const editing = useUi((s) => s.editing);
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

function Modal(props: { title: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className="modal-scrim" role="dialog" aria-modal="true" aria-label={props.title} onKeyDown={(e) => e.key === "Escape" && closeDialog()} onClick={closeDialog}>
      <div className={`modal ${props.wide ? "wide" : ""}`} onClick={(e) => e.stopPropagation()}>
        <Panel title={props.title} hazard>
          {props.children}
        </Panel>
      </div>
    </div>
  );
}

// ---- palette: a side drawer so panels can be dragged out of it onto the grid

function Palette({ dest }: { dest: { tab: string; group?: string | null } }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("ALL");
  const tabs = useTabs();
  const where = dest.group ? `INTO ${findItem(tabs, dest.group)?.item.kind === "group" ? ((findItem(tabs, dest.group)!.item as GroupItem).title ?? "GROUP") : "GROUP"}` : `ON ${tabs.find((t) => t.id === dest.tab)?.name ?? ""}`;
  const blocks: { type: string; title: string; description: string; category: string }[] = [
    { type: "spacer", title: "SPACER", description: "Empty, resizable space to line panels up.", category: "LAYOUT" },
    { type: "group", title: "GROUP", description: "A framed container: everything in it moves, copies and resizes together.", category: "LAYOUT" },
    ...[...PANEL_TYPES.values()].map((t: PanelTypeDef) => ({ type: t.type, title: t.title, description: t.description, category: t.category })),
  ];
  const cats = ["ALL", "LAYOUT", ...CATEGORIES];
  const shown = blocks.filter((b) => (cat === "ALL" || b.category === cat) && (!q || `${b.title} ${b.description} ${b.type}`.toLowerCase().includes(q.toLowerCase())));
  const add = (type: string) => {
    const item = makeItem(type);
    editTabs((t) => insertItem(t, item, dest));
    closeDialog();
  };
  return (
    <aside className="palette" role="dialog" aria-label="Add a panel" onKeyDown={(e) => e.key === "Escape" && closeDialog()}>
      <div className="palette-head">
        <strong>ADD {where}</strong>
        <button className="chip" onClick={closeDialog} aria-label="Close">
          ✕
        </button>
      </div>
      <input autoFocus className="palette-search" placeholder="SEARCH PANELS…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search panels" />
      <div className="palette-cats" role="tablist">
        {cats.map((c) => (
          <button key={c} role="tab" aria-selected={cat === c} className={`chip ${cat === c ? "on" : ""}`} onClick={() => setCat(c)}>
            {c}
          </button>
        ))}
      </div>
      <p className="dim" style={{ fontSize: 11, margin: 0 }}>
        CLICK TO ADD, OR DRAG ONTO THE CONSOLE.
      </p>
      <div className="palette-list">
        {shown.map((b) => (
          <button key={b.type} className="palette-card" draggable onDragStart={(e) => startNewDrag(e, b.type)} onDragEnd={endDrag} onClick={() => add(b.type)} title={b.description}>
            <b>{b.title}</b>
            <span className="dim">{b.category}</span>
            <small>{b.description}</small>
          </button>
        ))}
        {!shown.length && <div className="dim">NOTHING MATCHES.</div>}
      </div>
    </aside>
  );
}

// ---- item settings

function ItemSettings({ id }: { id: string }) {
  const tabs = useTabs();
  const found = findItem(tabs, id);
  const [draft, setDraft] = useState<Item | null>(() => (found ? structuredClone(found.item) : null));
  const [fields, setFields] = useState(false);
  if (!found || !draft) return null;
  const set = (p: ItemPatch) => setDraft((d) => ({ ...d!, ...p }) as Item);
  const apply = () => {
    const { span, height, title, hazard, frame, layout, config } = draft as Item & ItemPatch;
    editTabs((t) => updateItem(t, id, { span, height, title, hazard, frame, layout, config }));
    closeDialog();
  };
  const def = draft.kind === "panel" ? panelType(draft.type) : undefined;
  const isData = draft.kind === "panel" && (draft.type === "data" || draft.type === "chart");

  if (fields && draft.kind === "panel")
    return (
      <DataPanelEditor
        initial={{ title: titleOf(draft), fields: (Array.isArray(draft.config?.fields) ? draft.config.fields : []) as FieldSpec[] }}
        isCustom
        onCancel={() => setFields(false)}
        onSave={(spec) => {
          setDraft({ ...draft, title: spec.title, config: { ...draft.config, fields: spec.fields } });
          setFields(false);
        }}
      />
    );

  const kindName = draft.kind === "panel" ? (def?.title ?? draft.type) : draft.kind === "group" && draft.layout === "stack" ? "STACK" : draft.kind.toUpperCase();
  return (
    <Modal title={`SETTINGS — ${kindName}`} wide={draft.kind === "panel" && !!def?.Settings}>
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
        {isData && <PushButton label="EDIT FIELDS…" face="amber" onPress={() => setFields(true)} />}
        {draft.kind === "panel" && def?.Settings && <def.Settings item={draft} setConfig={(p) => setDraft((d) => ({ ...(d as PanelItem), config: { ...(d as PanelItem).config, ...p } }))} />}
        {draft.kind === "panel" && draft.type === "camera" && (
          <p className="dim" style={{ fontSize: 11, margin: 0 }}>
            PICK THE CAMERA ON THE PANEL ITSELF; EACH CAMERA PANEL REMEMBERS ITS OWN CHOICE.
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
    </Modal>
  );
}

// ---- move / copy to another tab

function SendTo({ id }: { id: string }) {
  const tabs = useTabs();
  const f = findItem(tabs, id);
  if (!f) return null;
  const name = f.item.kind === "panel" ? titleOf(f.item) : f.item.kind === "group" ? f.item.title || "GROUP" : "SPACER";
  return (
    <Modal title={`SEND "${name}" TO A TAB`}>
      <div className="sendto">
        {tabs.map((t) => (
          <div key={t.id} className="sendto-row">
            <b>{t.name}</b>
            <span className="dim">{t.sub}</span>
            <PushButton label="MOVE HERE" disabled={t.id === f.tab.id && !f.parent} onPress={() => (editTabs((x) => moveItem(x, id, { tab: t.id })), closeDialog())} />
            <PushButton label="COPY HERE" onPress={() => (editTabs((x) => copyItemToTab(x, id, t.id)), closeDialog())} />
          </div>
        ))}
        <div className="sendto-row">
          <b>NEW TAB</b>
          <span />
          <PushButton
            label="MOVE TO NEW"
            onPress={() => {
              const nm = prompt("Name of the new tab?", name)?.trim();
              if (!nm) return;
              editTabs((x) => {
                const r = addTab(x, nm);
                return moveItem(r.tabs, id, { tab: r.id });
              });
              closeDialog();
            }}
          />
          <PushButton
            label="COPY TO NEW"
            onPress={() => {
              const nm = prompt("Name of the new tab?", name)?.trim();
              if (!nm) return;
              editTabs((x) => {
                const r = addTab(x, nm);
                return copyItemToTab(r.tabs, id, r.id);
              });
              closeDialog();
            }}
          />
        </div>
      </div>
    </Modal>
  );
}

// ---- tab settings

function TabSettings({ id }: { id: string }) {
  const tabs = useTabs();
  const roles = useRoles();
  const i = tabs.findIndex((t) => t.id === id);
  const tab = tabs[i];
  const [name, setName] = useState(tab?.name ?? "");
  const [sub, setSub] = useState(tab?.sub ?? "");
  const [vis, setVis] = useState<string[]>(tab?.roles ?? []);
  if (!tab) return null;
  return (
    <Modal title={`TAB — ${tab.name}`}>
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          editTabs((t) => updateTab(t, id, { name, sub, roles: vis }));
          closeDialog();
        }}
      >
        <div className="row">
          <label className="field">
            NAME
            <input autoFocus value={name} maxLength={24} onChange={(e) => setName(e.target.value.toUpperCase())} />
          </label>
          <label className="field">
            SUBTITLE
            <input value={sub} maxLength={24} onChange={(e) => setSub(e.target.value.toUpperCase())} />
          </label>
        </div>
        <div className="field">
          WHO SEES THIS TAB (NONE TICKED = EVERYONE)
          <div className="sw-roles">
            {roles.map((r) => (
              <label key={r.id} title={r.description}>
                <input type="checkbox" checked={vis.includes(r.id)} onChange={(e) => setVis(e.target.checked ? [...vis, r.id] : vis.filter((x) => x !== r.id))} />
                {r.name}
              </label>
            ))}
          </div>
          <span className="dim" style={{ fontSize: 11 }}>
            IN LAYOUT EDIT EVERY TAB SHOWS. A BROWSER WITH NO ROLE SEES ONLY TABS LEFT OPEN TO EVERYONE.
          </span>
        </div>
        <div className="row">
          <PushButton label="◀ MOVE LEFT" disabled={i === 0} onPress={() => editTabs((t) => moveTab(t, id, i - 1))} />
          <PushButton label="MOVE RIGHT ▶" disabled={i === tabs.length - 1} onPress={() => editTabs((t) => moveTab(t, id, i + 1))} />
          <PushButton
            label="DUPLICATE TAB"
            onPress={() => {
              const r = duplicateTab(currentTabs(), id);
              editTabs(() => r.tabs);
              closeDialog();
              if (r.id) location.hash = `/${r.id}`;
            }}
          />
          <PushButton
            label="DELETE TAB"
            face="red"
            disabled={tabs.length <= 1}
            onPress={() => {
              if (!confirm(`Delete the ${tab.name} tab and its ${allItems(tab.items).length} item(s)? (Undo brings it back.)`)) return;
              editTabs((t) => removeTab(t, id));
              closeDialog();
              location.hash = `/${tabs[i === 0 ? 1 : 0].id}`;
            }}
          />
        </div>
        <div className="row">
          <PushButton label="CANCEL" onPress={closeDialog} />
          <button className="pb amber-face" type="submit">
            <span className="pip" />
            APPLY
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** "+ TAB" in the tab bar. */
export function addTabInteractive() {
  const name = prompt("Name of the new tab?", "NEW TAB")?.trim();
  if (!name) return;
  let id = "";
  editTabs((t) => {
    const r = addTab(t, name);
    id = r.id;
    return r.tabs;
  });
  if (id) location.hash = `/${id}`;
}

// ---- roles & permissions (game PC only)

const BOARD_SHORT: Record<SwitchboardKind, string> = { power: "PWR", propellant: "PROP", comms: "COMM", life: "LIFE" };

const PERMS: { key: "command" | "lead" | "vote" | "simsup" | "hidden" | "allTabs"; label: string; help: string }[] = [
  { key: "command", label: "COMMAND", help: "Send commands to the craft: buttons, switches, throttle, keyboard flying and driving" },
  { key: "lead", label: "LEAD", help: "Call polls, edit flight rules, start/reset the mission (with no lead role present, any voting role may)" },
  { key: "vote", label: "VOTE", help: "Answer Go/No-Go polls" },
  { key: "simsup", label: "SIMSUP", help: "Run the fault engine and see fault details" },
  { key: "hidden", label: "HIDDEN", help: "Left off the roster the rest of the team sees" },
  { key: "allTabs", label: "ALL TABS", help: "Sees every tab, even tabs open only to other roles (single player)" },
];

function RolesDialog() {
  const live = useRoles();
  const connected = useOps((s) => s.connected);
  const local = useGamePc();
  const editable = connected && local;
  const [draft, setDraft] = useState<RoleDef[]>(() => structuredClone(live));
  const [err, setErr] = useState<string | null>(null);
  const lastError = useOps((s) => s.lastError);
  const patch = (i: number, p: Partial<RoleDef>) => setDraft((d) => d.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const perm = (i: number, k: keyof RoleDef["perms"], v: unknown) => setDraft((d) => d.map((r, j) => (j === i ? { ...r, perms: { ...r.perms, [k]: v } } : r)));
  const move = (i: number, dir: -1 | 1) =>
    setDraft((d) => {
      const j = i + dir;
      if (j < 0 || j >= d.length) return d;
      const n = [...d];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  return (
    <Modal title="ROLES & PERMISSIONS" wide>
      <p className="dim" style={{ fontSize: 12, margin: 0 }}>
        {editable
          ? "CHANGES APPLY TO EVERYONE AT ONCE AND ARE SAVED TO config/default-ui.json."
          : connected
            ? "READ ONLY: ROLES CAN ONLY BE CHANGED FROM A BROWSER ON THE GAME PC."
            : "READ ONLY: NO MISSION OPS HUB (RUN npm run dev ON THE GAME PC AND OPEN THE PAGE THERE)."}
      </p>
      <div className="roles-table" role="table" aria-label="Roles">
        <div className="roles-row head" role="row">
          <span>NAME</span>
          <span>DESCRIPTION</span>
          {PERMS.map((p) => (
            <span key={p.key} title={p.help}>
              {p.label}
            </span>
          ))}
          <span title="Switchboards this role works">BOARDS</span>
          <span />
        </div>
        {draft.map((r, i) => (
          <div className="roles-row" role="row" key={r.id}>
            <input value={r.name} disabled={!editable} maxLength={24} onChange={(e) => patch(i, { name: e.target.value.toUpperCase() })} aria-label={`Name of ${r.id}`} title={`id ${r.id}`} />
            <input value={r.description} disabled={!editable} maxLength={120} onChange={(e) => patch(i, { description: e.target.value })} aria-label={`Description of ${r.name}`} />
            {PERMS.map((p) => (
              <input key={p.key} type="checkbox" disabled={!editable} checked={r.perms[p.key]} onChange={(e) => perm(i, p.key, e.target.checked)} aria-label={`${r.name} ${p.label}`} title={p.help} />
            ))}
            <span className="roles-boards">
              {BOARDS.map((b: SwitchboardKind) => (
                <label key={b} title={BOARD[b].title}>
                  <input type="checkbox" disabled={!editable} checked={r.perms.boards.includes(b)} onChange={(e) => perm(i, "boards", e.target.checked ? [...r.perms.boards, b] : r.perms.boards.filter((x) => x !== b))} />
                  {BOARD_SHORT[b]}
                </label>
              ))}
            </span>
            <span className="roles-tools">
              <button type="button" disabled={!editable || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${r.name} up`}>
                ▲
              </button>
              <button type="button" disabled={!editable || i === draft.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${r.name} down`}>
                ▼
              </button>
              <button type="button" disabled={!editable || r.id === OBSERVER} onClick={() => setDraft((d) => d.filter((_, j) => j !== i))} aria-label={`Delete ${r.name}`} title={r.id === OBSERVER ? "The fallback role can't be deleted" : "Delete role (members move to OBSERVER)"}>
                ✕
              </button>
            </span>
          </div>
        ))}
      </div>
      {(err || lastError) && <div className="screen amber">{err ?? lastError}</div>}
      <div className="row">
        <PushButton
          label="+ ROLE"
          disabled={!editable}
          onPress={() => {
            const name = prompt("Name of the new role?", "PAYLOAD 2")?.trim().toUpperCase();
            if (!name) return;
            setDraft((d) => {
              const role: RoleDef = { id: roleIdFrom(name, d.map((r) => r.id)), name, description: "", perms: { command: true, lead: false, vote: true, simsup: false, hidden: false, boards: [], allTabs: false } };
              const obs = d.findIndex((r) => r.id === OBSERVER);
              return obs < 0 ? [...d, role] : [...d.slice(0, obs), role, ...d.slice(obs)];
            });
          }}
        />
        <PushButton label="FACTORY ROLES" disabled={!editable} onPress={() => setDraft(structuredClone(BUILTIN_CONFIG.roles))} />
        <span className="edit-sep" />
        <PushButton label={editable ? "CANCEL" : "CLOSE"} onPress={closeDialog} />
        {editable && (
          <button
            className="pb amber-face"
            onClick={() => {
              const clean = sanitizeRoles(draft);
              if (!clean.some((r) => r.perms.lead)) {
                if (!confirm("No role has LEAD: anyone who votes will be able to call polls. Apply anyway?")) return;
              }
              setErr(null);
              opsSetRoles(clean);
              closeDialog();
            }}
          >
            <span className="pip" />
            APPLY TO EVERYONE
          </button>
        )}
      </div>
    </Modal>
  );
}

// ---- export / import

function ImportExport() {
  const tabs = useTabs();
  const [text, setText] = useState(() => JSON.stringify({ version: 2, tabs }, null, 2));
  const [err, setErr] = useState("");
  const size = useMemo(() => `${tabs.length} TABS, ${tabs.reduce((n, t) => n + allItems(t.items).length, 0)} ITEMS`, [tabs]);
  return (
    <Modal title="LAYOUT EXPORT / IMPORT" wide>
      <p className="dim" style={{ margin: 0, fontSize: 12 }}>
        YOUR LAYOUT ({size}) AS JSON: COPY OR DOWNLOAD IT TO BACK IT UP OR SHARE IT; PASTE ONE AND APPLY TO LOAD IT. ROLES ARE NOT PART OF IT.
      </p>
      <textarea className="layout-json" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label="Layout JSON" />
      {err && <div className="screen amber">{err}</div>}
      <div className="row">
        <PushButton label="COPY" onPress={() => navigator.clipboard?.writeText(text)} />
        <PushButton
          label="DOWNLOAD"
          onPress={() => {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
            a.download = "mission-control-layout.json";
            a.click();
            URL.revokeObjectURL(a.href);
          }}
        />
        <label className="pb" style={{ cursor: "pointer" }}>
          <span className="pip" />
          OPEN FILE…
          <input
            type="file"
            accept="application/json,.json"
            style={{ display: "none" }}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setText(await f.text());
            }}
          />
        </label>
        <PushButton
          label="FACTORY LAYOUT"
          face="red"
          onPress={() => {
            if (confirm("Replace your layout with the factory one (the twelve original stations)? Undo brings yours back.")) {
              editTabs(() => structuredClone(BUILTIN_CONFIG.tabs));
              closeDialog();
            }
          }}
        />
        <span className="edit-sep" />
        <PushButton label="CANCEL" onPress={closeDialog} />
        <button
          className="pb amber-face"
          onClick={() => {
            try {
              const raw = JSON.parse(text);
              const next = sanitizeTabs(Array.isArray(raw) ? raw : raw.tabs);
              editTabs(() => next);
              closeDialog();
            } catch (e) {
              setErr(`INVALID LAYOUT: ${(e as Error).message}`);
            }
          }}
        >
          <span className="pip" />
          APPLY
        </button>
      </div>
    </Modal>
  );
}
