import { Component, type ReactNode } from "react";
import type { ModuleSpec } from "../../core/layout/modules";
import { SourcesContext } from "../../app/sources";
import { Gates } from "../gates";
import { moduleType, SOURCES } from "../registry";

/** A panel's contents: its modules one above the other, each with its heading. */
export function ModuleStack({ modules, itemId }: { modules: readonly ModuleSpec[]; itemId: string }) {
  if (!modules.length) return <div className="screen dim">EMPTY PANEL: IN LAYOUT EDIT, PRESS ⚙ TO ADD MODULES</div>;
  return (
    <SourcesContext.Provider value={SOURCES}>
      {modules.map((m) => (
        <ModuleView key={m.id} module={m} itemId={itemId} />
      ))}
    </SourcesContext.Provider>
  );
}

function ModuleView({ module, itemId }: { module: ModuleSpec; itemId: string }) {
  const def = moduleType(module.kind);
  return (
    <div className="module" data-module={module.kind}>
      {module.title && <h3 className="module-title">{module.title}</h3>}
      {def ? (
        <ModuleBoundary kind={module.kind}>
          <Gates requires={def.requires} what={(module.title || def.title).toUpperCase()}>
            <def.Render module={module} itemId={itemId} />
          </Gates>
        </ModuleBoundary>
      ) : (
        <div className="screen amber">UNKNOWN MODULE "{module.kind}" (FROM A NEWER VERSION?)</div>
      )}
    </div>
  );
}

/** Keeps a module that throws (bad settings from a file, say) from blanking the whole console. */
class ModuleBoundary extends Component<{ kind: string; children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  render() {
    if (this.state.error)
      return (
        <div className="screen amber">
          MODULE "{this.props.kind}" FAILED: {this.state.error.toUpperCase()}
        </div>
      );
    return this.props.children;
  }
}
