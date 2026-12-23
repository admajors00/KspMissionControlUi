/**
 * Where a module reads a value: a Telemachus key such as "v.altitude", or a field of a source that a feature works out
 * itself, written "@<source>.<field>" (for example "@target.closest").
 */

export const SOURCE_MARK = "@";

export interface SourceRef {
  source: string;
  field: string;
}

/** The source and field a key names, or null for a telemetry key. */
export function parseSourceKey(key: string): SourceRef | null {
  if (!key.startsWith(SOURCE_MARK)) return null;
  const dot = key.indexOf(".");
  if (dot < 2 || dot === key.length - 1) return null;
  return { source: key.slice(1, dot), field: key.slice(dot + 1) };
}

export const sourceKey = (source: string, field: string): string => `${SOURCE_MARK}${source}.${field}`;

export const isSourceKey = (key: string): boolean => parseSourceKey(key) !== null;
