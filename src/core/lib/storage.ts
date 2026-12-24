import { type StoreApi, createStore } from "zustand/vanilla";

/** Small string storage (localStorage in the browser, memory in tests). Never throws: a blocked or full store just forgets. */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
  /** Every key saved. */
  keys(): string[];
}

export function memoryStorage(initial: Record<string, string> = {}): KeyValueStore {
  const m = new Map(Object.entries(initial));
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k), keys: () => [...m.keys()] };
}

/** This browser's localStorage; the app keeps working (for this visit) when it is full or blocked. */
export const browserStorage: KeyValueStore = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* full or blocked */
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* blocked */
    }
  },
  keys() {
    try {
      return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k): k is string => k !== null);
    } catch {
      return [];
    }
  },
};

/** Read JSON and validate it. `sanitize` gets undefined when nothing (readable) is saved. */
export function readJson<T>(storage: KeyValueStore, key: string, sanitize: (raw: unknown) => T): T {
  const text = storage.get(key);
  if (text !== null) {
    try {
      return sanitize(JSON.parse(text));
    } catch {
      /* unreadable: as if nothing was saved */
    }
  }
  return sanitize(undefined);
}

export function writeJson(storage: KeyValueStore, key: string, value: unknown): void {
  storage.set(key, JSON.stringify(value));
}

/** One saved settings object: a store the UI can watch, written back to storage on every `set`. */
export interface SavedSettings<T extends object> {
  readonly store: StoreApi<T>;
  get(): T;
  set(next: T): void;
}

export function savedSettings<T extends object>(storage: KeyValueStore, key: string, sanitize: (raw: unknown) => T): SavedSettings<T> {
  const store = createStore<T>(() => readJson(storage, key, sanitize));
  return {
    store,
    get: store.getState,
    set(next) {
      store.setState(next, true);
      writeJson(storage, key, next);
    },
  };
}
