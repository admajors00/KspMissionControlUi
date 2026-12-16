/**
 * The layer rules (see CLAUDE.md, "Architecture map"), checked on the import statements. A failure names the file and
 * the import: move the code to the layer it belongs in, or reach it through an abstraction, rather than adding an exception.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "..");
const TEST = /\.test\.tsx?$/;

const files = ["shared", "src", "server"].flatMap((dir) =>
  readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .map((f) => posix.join(dir, f.replaceAll("\\", "/")))
    .filter((f) => /\.tsx?$/.test(f) && !TEST.test(f)),
);
const known = new Set(files);

/** The repo file a relative import means; null for anything else (styles, JSON). */
function target(from: string, spec: string): string | null {
  const base = posix.join(dirname(from), spec);
  return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((f) => known.has(f)) ?? null;
}

interface Import {
  from: string;
  spec: string;
  to: string | null;
  /** Erased when compiled. */
  typeOnly: boolean;
}
const imports: Import[] = files.flatMap((from) => {
  const text = readFileSync(join(ROOT, from), "utf8");
  const found = [...text.matchAll(/^(?:import|export)\s+(type\s+)?(?:[^"';]*?\sfrom\s+)?"([^"]+)"/gm)].map((m) => ({ spec: m[2], typeOnly: !!m[1] }));
  const dynamic = [...text.matchAll(/import\("([^"]+)"\)/g)].map((m) => ({ spec: m[1], typeOnly: false }));
  return [...found, ...dynamic].map((i) => ({ from, ...i, to: i.spec.startsWith(".") ? target(from, i.spec) : null }));
});

/** Each part of the code and what it may import, besides itself. */
const MAY_IMPORT: Record<string, string[]> = {
  shared: [],
  server: ["shared"],
  "src/core": ["shared"],
  "src/app": ["src/core", "shared"],
  "src/ui": ["src/core", "shared"],
  "src/widgets": ["src/ui", "src/app", "src/core", "shared"],
  "src/features": ["src/widgets", "src/ui", "src/app", "src/core", "shared"],
  "src/layout": ["src/features", "src/widgets", "src/ui", "src/app", "src/core", "shared"],
  "src/shell": ["src/layout", "src/features", "src/widgets", "src/ui", "src/app", "src/core", "shared"],
};
const partOf = (file: string) => Object.keys(MAY_IMPORT).find((p) => file.startsWith(`${p}/`));
const show = (i: Import) => `${i.from} imports ${i.to ?? i.spec}`;

describe("architecture", () => {
  it("finds the code, all of it in a known part", () => {
    expect(imports.filter((i) => i.to).length).toBeGreaterThan(200);
    expect(files.filter((f) => !partOf(f))).toEqual(["src/main.tsx"]);
  });

  it("imports only point down the layers", () => {
    const bad = imports.filter((i) => {
      const from = partOf(i.from);
      const to = i.to && partOf(i.to);
      return from && to && from !== to && !MAY_IMPORT[from].includes(to);
    });
    expect(bad.map(show)).toEqual([]);
  });

  it("features don't import each other", () => {
    const featureOf = (f: string) => /^src\/features\/([^/]+)\//.exec(f)?.[1];
    const bad = imports.filter((i) => {
      const from = featureOf(i.from);
      const to = i.to && featureOf(i.to);
      return from && to && from !== to;
    });
    expect(bad.map(show)).toEqual([]);
  });

  it("the core and the shared code don't use React", () => {
    const bad = imports.filter((i) => /^(shared|src\/core)\//.test(i.from) && /^(react|react-dom|zustand)(\/(?!vanilla)|$)/.test(i.spec));
    expect(bad.map(show)).toEqual([]);
  });

  it("only storage.ts touches localStorage", () => {
    expect(files.filter((f) => /\blocalStorage\.\w/.test(readFileSync(join(ROOT, f), "utf8")))).toEqual(["src/core/lib/storage.ts"]);
  });

  it("has no import cycles", () => {
    const next = new Map<string, string[]>();
    for (const i of imports) if (i.to && !i.typeOnly) next.set(i.from, [...(next.get(i.from) ?? []), i.to]);
    const done = new Set<string>();
    const cycles: string[] = [];
    const visit = (f: string, path: string[]) => {
      const at = path.indexOf(f);
      if (at >= 0) return void cycles.push([...path.slice(at), f].join(" -> "));
      if (done.has(f)) return;
      for (const n of next.get(f) ?? []) visit(n, [...path, f]);
      done.add(f);
    };
    for (const f of files) visit(f, []);
    expect(cycles).toEqual([]);
  });
});
