import type { ModuleSpec } from "../../core/layout/modules";
import { useSession } from "../../app/hooks";
import { SourcesContext } from "../../app/sources";
import { ErrorBoundary } from "../../ui/ErrorBoundary";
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
  // a module that failed tries again after a reconnect or when a link comes or goes (kRPC answering, say)
  const resetKey = useSession((s) => `${s.gen}|${Object.values(s.links).map((l) => l.state).join(",")}`);
  return (
    <div className="module" data-module={module.kind}>
      {module.title && <h3 className="module-title">{module.title}</h3>}
      {def ? (
        <ErrorBoundary what={`MODULE "${module.kind}"`} resetKey={resetKey}>
          <Gates requires={def.requires} what={(module.title || def.title).toUpperCase()}>
            <def.Render module={module} itemId={itemId} />
          </Gates>
        </ErrorBoundary>
      ) : (
        <div className="screen amber">UNKNOWN MODULE "{module.kind}" (FROM A NEWER VERSION?)</div>
      )}
    </div>
  );
}
