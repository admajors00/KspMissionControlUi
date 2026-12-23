import { type CSSProperties, type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApiCatalog } from "../app/hooks";
import { useSources } from "../app/sources";
import { buildKeyCatalog, filterKeys, type KnownKey } from "../core/api/keyCatalog";

/** Every key a data link can name right now: computed source fields, the console keys and the live a.api catalog. */
export function useKeyCatalog(): { entries: KnownKey[]; byKey: ReadonlyMap<string, KnownKey> } {
  const api = useApiCatalog();
  const sources = useSources();
  return useMemo(() => {
    const entries = buildKeyCatalog(sources.values(), api);
    return { entries, byKey: new Map(entries.map((e) => [e.key, e])) };
  }, [api, sources]);
}

/** Most rows the dropdown draws at once; typing narrows the rest down. */
const MAX_SHOWN = 300;

/**
 * A data-link field: type a key, or press ▾ for a searchable dropdown of every key, grouped (computed values, console
 * keys, the live catalog). The dropdown sits on top of the page, so scrolling dialogs don't clip it.
 */
export function KeyPicker(props: { value: string; onChange: (key: string) => void; placeholder?: string; label: string; invalid?: boolean }) {
  const { entries } = useKeyCatalog();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [at, setAt] = useState<CSSProperties>({});
  const wrap = useRef<HTMLSpanElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const listId = useId();
  const shown = useMemo(() => filterKeys(entries, query).slice(0, MAX_SHOWN), [entries, query]);

  const show = () => {
    const r = wrap.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom;
    const up = below < 260 && r.top > below;
    setAt({ left: r.left, width: Math.max(r.width, 340), ...(up ? { bottom: window.innerHeight - r.top + 2, maxHeight: r.top - 8 } : { top: r.bottom + 2, maxHeight: below - 8 }) });
    setQuery("");
    setActive(0);
    setOpen(true);
  };
  const pick = (key: string) => {
    props.onChange(key);
    setOpen(false);
  };

  // Close on a click elsewhere, and when anything but the dropdown scrolls or the window resizes (it would drift).
  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) => t instanceof Node && (wrap.current?.contains(t) || menu.current?.contains(t));
    const down = (e: MouseEvent) => !inside(e.target) && setOpen(false);
    const scroll = (e: Event) => !inside(e.target) && setOpen(false);
    const resize = () => setOpen(false);
    document.addEventListener("mousedown", down);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("mousedown", down);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", resize);
    };
  }, [open]);

  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation(); // close the dropdown, not the dialog it sits in
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(shown.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault(); // never submit the settings form from here
      if (shown[active]) pick(shown[active].key);
    }
  };
  useEffect(() => {
    menu.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <span className="key-picker" ref={wrap}>
      <input
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        onKeyDown={(e) => e.key === "ArrowDown" && (e.preventDefault(), show())}
        placeholder={props.placeholder}
        aria-label={props.label}
        spellCheck={false}
        className={props.invalid ? "invalid" : ""}
      />
      <button type="button" className="kp-open" onClick={() => (open ? setOpen(false) : show())} aria-label={`Choose ${props.label.toLowerCase()}`} aria-expanded={open} aria-controls={listId} title="Choose from the list">
        ▾
      </button>
      {open &&
        createPortal(
          <div className="kp-menu" ref={menu} style={at} onKeyDown={keys}>
            <input autoFocus className="kp-search" value={query} onChange={(e) => (setQuery(e.target.value), setActive(0))} placeholder="SEARCH KEYS AND NAMES…" aria-label="Search data links" spellCheck={false} />
            <div className="kp-list" role="listbox" id={listId} aria-label={props.label}>
              {shown.map((e, i) => (
                <div key={e.key}>
                  {(i === 0 || shown[i - 1].group !== e.group) && <div className="kp-group">{e.group}</div>}
                  <button
                    type="button"
                    role="option"
                    data-i={i}
                    aria-selected={e.key === props.value}
                    className={`kp-item ${i === active ? "active" : ""} ${e.key === props.value ? "current" : ""}`}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(e.key)}
                  >
                    <span className="kp-label">{e.label}</span>
                    <span className="kp-key">{e.key}</span>
                  </button>
                </div>
              ))}
              {!shown.length && <div className="kp-group">NOTHING MATCHES: TYPE ANY KEY IN THE FIELD INSTEAD</div>}
            </div>
          </div>,
          document.body,
        )}
    </span>
  );
}
