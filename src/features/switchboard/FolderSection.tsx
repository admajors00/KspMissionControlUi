import { useState } from "react";
import { shortResource } from "../../../shared/domain/resources";
import { partLabel, totals } from "../../../shared/parts/types";
import type { BoardContext } from "./BoardContext";
import type { EditLayout } from "./boardLayout";
import { BOARD, fmtAmount } from "./boards";
import { assignPart, type BoardLayout, type Folder, moveFolder, removeFolder, renameFolder, toggleFolder } from "./folders";
import { PartCard } from "./PartCard";

const MIME_PART = "application/x-mc-part";

interface Props {
  folder: Folder;
  /** Every folder, for the parts' menus. */
  folders: Folder[];
  layout: BoardLayout;
  edit: EditLayout;
  present: string[];
  ctx: BoardContext;
  renaming: boolean;
  setRenaming: (id: string | null) => void;
}

/** A folder of parts: collapses, and takes parts dropped on it. The operator's own folders can be renamed and moved. */
export function FolderSection({ folder: f, folders, layout, edit, present, ctx, renaming, setRenaming }: Props) {
  const [over, setOver] = useState(false);
  const { hard } = ctx;
  const { resources } = BOARD[ctx.kind];
  const open = !layout.collapsed[f.id];
  const locked = f.parts.reduce((n, p) => n + p.resources.filter((r) => resources.includes(r.name) && r.max > 0 && !r.enabled).length, 0);
  const sum = present.map((r) => ({ r, ...totals(f.parts, r) })).filter((t) => t.max > 0 || t.isolated > 0);
  const ci = layout.folders.findIndex((x) => x.id === f.id);
  return (
    <section
      className={`sb-folder ${f.auto ? "auto" : "custom"} ${over ? "drop" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(MIME_PART)) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const label = e.dataTransfer.getData(MIME_PART);
        if (label) edit((l) => assignPart(l, label, f.id));
      }}
    >
      <header className="sb-folder-head">
        {renaming ? (
          <input
            className="sb-rename"
            autoFocus
            defaultValue={f.name}
            aria-label="Folder name"
            onFocus={(e) => e.target.select()}
            onBlur={(e) => {
              edit((l) => renameFolder(l, f.id, e.target.value.toUpperCase()));
              setRenaming(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") setRenaming(null);
            }}
          />
        ) : (
          <button className="sb-folder-toggle" aria-expanded={open} onClick={() => edit((l) => toggleFolder(l, f.id))}>
            <span className="sb-chev">{open ? "▾" : "▸"}</span>
            <span className="sb-folder-name">{f.name}</span>
            <span className="sb-folder-count">{f.parts.length}</span>
          </button>
        )}
        <span className="sb-folder-sum">
          {!hard &&
            sum.map((t) => (
              <span key={t.r}>
                {shortResource(t.r)} {fmtAmount(t.amount)}/{fmtAmount(t.max)}
              </span>
            ))}
          {locked > 0 && <span className="sb-iso">{locked} LOCKED</span>}
        </span>
        {!f.auto && !renaming && (
          <span className="sb-folder-tools">
            <button title="Rename" aria-label={`Rename ${f.name}`} onClick={() => setRenaming(f.id)}>
              ✎
            </button>
            <button title="Move up" aria-label={`Move ${f.name} up`} disabled={ci === 0} onClick={() => edit((l) => moveFolder(l, f.id, -1))}>
              ▲
            </button>
            <button title="Move down" aria-label={`Move ${f.name} down`} disabled={ci === layout.folders.length - 1} onClick={() => edit((l) => moveFolder(l, f.id, 1))}>
              ▼
            </button>
            <button title="Delete folder (its parts go back to their own groups)" aria-label={`Delete ${f.name}`} onClick={() => edit((l) => removeFolder(l, f.id))}>
              ✕
            </button>
          </span>
        )}
      </header>
      {open && (
        <div className="sb-folder-body">
          {f.parts.length === 0 && <div className="sb-empty">EMPTY: DRAG PARTS HERE, OR PICK THIS FOLDER IN A PART'S FOLDER MENU.</div>}
          {f.parts.map((p) => (
            <PartCard key={p.id} p={p} ctx={ctx} folders={folders} folderId={f.id} onMove={(to) => edit((l) => assignPart(l, partLabel(p), to))} />
          ))}
        </div>
      )}
    </section>
  );
}
