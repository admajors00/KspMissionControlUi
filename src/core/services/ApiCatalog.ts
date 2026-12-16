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

/** Telemachus's own key list (`a.api`), fetched once per connection and shared by the field pickers. */
export class ApiCatalog {
  readonly store = createStore<{ entries: ApiEntry[] | null; gen: number }>(() => ({ entries: null, gen: -1 }));

  constructor(private readonly session: GameSession) {}

  async load(): Promise<void> {
    const r = await this.session.run(K.api);
    if (Array.isArray(r.value)) this.store.setState({ entries: r.value as unknown as ApiEntry[], gen: this.session.store.getState().gen });
  }
  /** Load the list the first time it's needed on this connection. */
  async ensure(): Promise<void> {
    if (this.session.isOpen(TELEMACHUS) && this.store.getState().gen !== this.session.store.getState().gen) await this.load();
  }
}
