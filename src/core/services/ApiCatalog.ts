import { createStore } from "zustand/vanilla";
import { K } from "../api/keys";
import { TELEMACHUS } from "../links/ids";
import type { GameSession } from "./GameSession";

export interface ApiEntry {
  apistring: string;
  name: string;
  units?: string;
  plotable?: boolean;
  isAction?: boolean;
  category?: string;
}

/** One entry of Telemachus's `a.api` list, if it has the fields every entry has; null otherwise. */
export function parseApiEntry(raw: unknown): ApiEntry | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.apistring !== "string" || !v.apistring || typeof v.name !== "string") return null;
  const text = (x: unknown) => (typeof x === "string" ? x : undefined);
  const flag = (x: unknown) => (typeof x === "boolean" ? x : undefined);
  return { apistring: v.apistring, name: v.name, units: text(v.units), plotable: flag(v.plotable), isAction: flag(v.isAction), category: text(v.category) };
}

/** Telemachus's own key list (`a.api`), fetched once per connection and shared by the field pickers. */
export class ApiCatalog {
  readonly store = createStore<{ entries: ApiEntry[] | null; gen: number }>(() => ({ entries: null, gen: -1 }));

  constructor(private readonly session: GameSession) {}

  async load(): Promise<void> {
    const r = await this.session.run(K.api);
    if (!Array.isArray(r.value)) return;
    const entries = r.value.map(parseApiEntry).filter((e): e is ApiEntry => e !== null);
    this.store.setState({ entries, gen: this.session.store.getState().gen });
  }
  /** Load the list the first time it's needed on this connection. */
  async ensure(): Promise<void> {
    if (this.session.isOpen(TELEMACHUS) && this.store.getState().gen !== this.session.store.getState().gen) await this.load();
  }
}
