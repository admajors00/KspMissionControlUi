import { useMemo } from "react";
import { useApiCatalog } from "../../app/hooks";
import { useSources } from "../../app/sources";
import { sourceKey } from "../../core/layout/dataLink";
import { CURATED_KEYS, guessFormat } from "./formats";

export interface KnownKey {
  label: string;
  format: string;
  unit?: string;
}

/** Every key a data link can name: the curated ones, the live a.api catalog and every source field. */
export function useKeyCatalog(): ReadonlyMap<string, KnownKey> {
  const api = useApiCatalog();
  const sources = useSources();
  return useMemo(() => {
    const m = new Map<string, KnownKey>();
    for (const c of CURATED_KEYS) m.set(c.key, c);
    for (const s of sources.values()) for (const f of s.fields) m.set(sourceKey(s.id, f.id), { label: f.label, format: f.format, unit: f.unit });
    for (const e of api) if (!e.isAction && !m.has(e.apistring)) m.set(e.apistring, { label: (e.name ?? e.apistring).toUpperCase().slice(0, 24), ...guessFormat(e.apistring, e.units) });
    return m;
  }, [api, sources]);
}

/** The <datalist> the key inputs point at. */
export function KeyList({ id, catalog }: { id: string; catalog: ReadonlyMap<string, KnownKey> }) {
  return (
    <datalist id={id}>
      {[...catalog.entries()].map(([k, v]) => (
        <option key={k} value={k}>
          {v.label}
        </option>
      ))}
    </datalist>
  );
}
