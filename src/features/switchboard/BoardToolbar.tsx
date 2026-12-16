import type { EditLayout } from "./boardLayout";
import { addFolder, newFolderId, setAllCollapsed, setSort, type SortKey } from "./folders";

const SORTS: { id: SortKey; label: string }[] = [
  { id: "vessel", label: "CRAFT ORDER" },
  { id: "name", label: "NAME" },
  { id: "level", label: "LEVEL" },
];

/** Sort order, and folders: add, expand and collapse. */
export function BoardToolbar(props: { sort: SortKey; folderIds: string[]; hard: boolean; edit: EditLayout; onNewFolder: (id: string) => void }) {
  const { sort, folderIds, hard, edit } = props;
  return (
    <div className="sb-toolbar">
      <span className="sb-res-name">SORT</span>
      <div className="sb-seg" role="group" aria-label="Sort parts">
        {SORTS.map(({ id: k, label }) => (
          <button
            key={k}
            className={sort === k ? "on" : ""}
            aria-pressed={sort === k}
            disabled={k === "level" && hard}
            title={k === "level" && hard ? "Levels are hidden on HARD" : k === "level" ? "Emptiest first" : undefined}
            onClick={() => edit((l) => setSort(l, k))}
          >
            {label}
          </button>
        ))}
      </div>
      <span className="sb-toolbar-gap" />
      <button
        className="sb-tool"
        onClick={() => {
          const id = newFolderId();
          edit((l) => addFolder(l, "NEW FOLDER", id));
          props.onNewFolder(id);
        }}
      >
        + FOLDER
      </button>
      <button className="sb-tool" onClick={() => edit((l) => setAllCollapsed(l, folderIds, false))}>
        EXPAND ALL
      </button>
      <button className="sb-tool" onClick={() => edit((l) => setAllCollapsed(l, folderIds, true))}>
        COLLAPSE ALL
      </button>
    </div>
  );
}
