import { useEffect } from "react";
import { create } from "zustand";
import { K } from "../api/keys";
import { getClient, useMC } from "./store";

export interface ApiEntry {
  apistring: string;
  name: string;
  units?: string;
  plotable?: boolean;
  isAction?: boolean;
  category?: string;
}

/** The plugin's own key list (`a.api`), fetched once per connection and shared by the field pickers. */
export const useApiCatalog = create<{ entries: ApiEntry[] | null; gen: number }>(() => ({ entries: null, gen: -1 }));

export async function loadApiCatalog(): Promise<void> {
  const r = await getClient()?.run(K.api);
  if (Array.isArray(r?.value)) useApiCatalog.setState({ entries: r!.value as unknown as ApiEntry[], gen: useMC.getState().gen });
}

/** Read keys from `a.api` (no actions), loading the list the first time it's needed on this link. */
export function useReadableKeys(): ApiEntry[] {
  const link = useMC((s) => s.link);
  const gen = useMC((s) => s.gen);
  const { entries, gen: loadedGen } = useApiCatalog();
  useEffect(() => {
    if (link === "open" && loadedGen !== gen) void loadApiCatalog();
  }, [link, gen, loadedGen]);
  return (entries ?? []).filter((e) => !e.isAction);
}

/** Action keys from `a.api` (commands a switch can send), loading the list the first time it's needed. */
export function useActionKeys(): ApiEntry[] {
  useReadableKeys(); // triggers the load
  const entries = useApiCatalog((s) => s.entries);
  return (entries ?? []).filter((e) => e.isAction);
}
