import { createContext, type ReactNode, useContext, useMemo } from "react";
import type { TelemetryValue } from "../core/api/protocol";
import { parseSourceKey } from "../core/layout/dataLink";
import { useTelemetry } from "./hooks";

/**
 * Sources: values a feature works out itself (the closest approach to the target, the link state…), which modules can
 * show like telemetry by naming "@<source>.<field>" as their key.
 */

export interface SourceField {
  id: string;
  label: string;
  /** A format id (instruments/formats.ts) that suits the value. */
  format: string;
  unit?: string;
}

export interface SourceDef {
  /** Saved in layouts as part of a key: never rename one. */
  id: string;
  title: string;
  fields: readonly SourceField[];
  /** A hook: the current value of every field, by field id. */
  useValues: () => Readonly<Record<string, TelemetryValue | undefined>>;
}

export const defineSource = (def: SourceDef): SourceDef => def;

/** The sources the features declare, given by the layout (which knows the features). */
export const SourcesContext = createContext<ReadonlyMap<string, SourceDef>>(new Map());

export function useSources(): ReadonlyMap<string, SourceDef> {
  return useContext(SourcesContext);
}

export type ReadValue = (key: string | undefined) => TelemetryValue | undefined;

/**
 * Streams `keys`, telemetry and source fields alike, and draws `children` with a function that reads them. Each source
 * in use is its own component (calling its hook), so the set of sources can change without breaking the hook rules.
 */
export function WithValues({ keys, chart, children }: { keys: readonly string[]; chart?: boolean; children: (read: ReadValue) => ReactNode }) {
  const sources = useSources();
  const sig = keys.join("|");
  const { tele, used } = useMemo(() => {
    const t = new Set<string>();
    const s = new Set<string>();
    for (const k of keys) {
      if (!k) continue;
      const ref = parseSourceKey(k);
      if (!ref) t.add(k);
      else if (sources.has(ref.source)) s.add(ref.source);
    }
    return { tele: [...t], used: [...s].sort() };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, sources]);
  const vals = useTelemetry(tele, { chart });
  const base: ReadValue = (k) => (k && !parseSourceKey(k) ? vals[tele.indexOf(k)] : undefined);
  let draw = children;
  for (const id of [...used].reverse()) {
    const inner = draw;
    const def = sources.get(id)!;
    draw = (read) => (
      <SourceReader key={id} def={def} read={read}>
        {inner}
      </SourceReader>
    );
  }
  return draw(base);
}

function SourceReader({ def, read, children }: { def: SourceDef; read: ReadValue; children: (read: ReadValue) => ReactNode }) {
  const values = def.useValues();
  return children((k) => {
    const ref = k ? parseSourceKey(k) : null;
    return ref?.source === def.id ? values[ref.field] : read(k);
  });
}
