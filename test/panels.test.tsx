/** Every panel type draws, alone and joined to the ops hub, and with whatever settings a saved layout might hold. */
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Item, PanelItem } from "../shared/config/model";
import { ServicesProvider } from "../src/app/ServicesProvider";
import type { Services } from "../src/app/services";
import { DEFAULT_CONFIG } from "../src/core/layout/defaults";
import { ModuleStack } from "../src/layout/modules/ModuleStack";
import { PanelContents } from "../src/layout/PanelContents";
import { ModuleListEditor } from "../src/layout/modules/ModuleListEditor";
import { MODULE_TYPES, PANEL_TYPES, titleOf } from "../src/layout/registry";
import { TabView } from "../src/layout/TabView";
import { ErrorBoundary } from "../src/ui/ErrorBoundary";
import { fakeServices, joinHub, meetEverything } from "./fakes";

const panelsIn = (items: Item[]): PanelItem[] => items.flatMap((i) => (i.kind === "panel" ? [i] : i.kind === "group" ? panelsIn(i.items) : []));

/** Server rendering reads a store's initial state: make it the current one, so the tests can set the scene first. */
function showCurrentState(services: Services) {
  for (const part of Object.values(services)) {
    const store = (part as { store?: { getState(): unknown; getInitialState(): unknown } }).store;
    if (store) store.getInitialState = store.getState;
  }
}
function draw(node: ReactNode, setUp?: (s: Services) => void): string {
  const { services } = fakeServices();
  setUp?.(services);
  showCurrentState(services);
  return renderToString(<ServicesProvider services={services}>{node}</ServicesProvider>);
}

describe("panel registry", () => {
  it("has every panel type the default layout uses", () => {
    const used = new Set(DEFAULT_CONFIG.tabs.flatMap((t) => panelsIn(t.items)).map((p) => p.type));
    expect(used.size).toBeGreaterThan(10);
    expect([...used].filter((t) => !PANEL_TYPES.has(t))).toEqual([]);
  });

  it.each([...PANEL_TYPES.values()].map((d) => [d.type, d] as const))("draws %s", (type, def) => {
    const configs = [undefined, { fields: "nonsense", board: 7, feed: null, switches: {}, text: 3, kind: 4 }, { modules: "nonsense" }, { modules: [{ kind: "list" }] }];
    for (const config of configs) {
      const item: PanelItem = { kind: "panel", id: "x", type, span: def.span, config };
      const panel = <PanelContents item={item} />;
      const solo = draw(panel);
      const met = draw(panel, meetEverything);
      expect(solo).not.toContain("FAILED");
      expect(met).not.toContain("FAILED");
      // a panel of modules that need the hub, kRPC or a mod shows why they're missing until they're there
      if (def.modulesOf(item).some((m) => MODULE_TYPES.get(m.kind)?.requires)) expect(solo).not.toBe(met);
      expect(titleOf(item)).not.toBe("");
    }
  });

  it("draws a panel of no modules, and one of a module type it doesn't know", () => {
    expect(draw(<ModuleStack modules={[]} itemId="x" />)).toContain("EMPTY PANEL");
    expect(draw(<ModuleStack modules={[{ id: "m0", kind: "from-the-future" }]} itemId="x" />)).toContain("UNKNOWN MODULE");
    expect(draw(<PanelContents item={{ kind: "panel", id: "x", type: "from-the-future", span: 4 }} />)).toContain("UNKNOWN PANEL TYPE");
  });

  it.each(DEFAULT_CONFIG.tabs.map((t) => [t.name, t] as const))("draws the %s tab", (_name, tab) => {
    expect(draw(<TabView tab={tab} />)).toContain(`data-tab="${tab.id}"`);
    expect(draw(<TabView tab={tab} />, joinHub)).toContain(`data-tab="${tab.id}"`);
  });
});

/** Everything met but one requirement. */
function unmeet(s: Services, r: string) {
  meetEverything(s);
  if (r === "ops") s.ops.store.setState({ connected: false, pub: null });
  if (r === "simsup") s.ops.store.setState({ connected: false });
  if (r === "krpc") s.session.store.setState((st) => ({ links: Object.fromEntries(Object.entries(st.links).filter(([id]) => id !== "krpc")) }));
  if (r.startsWith("mod:")) s.telemetry.receive({ "a.mods": { [r.slice(4)]: false } });
}

describe("module registry", () => {
  const odd = { items: "nonsense", options: 7, any: {}, when: "x", text: 3, feed: null, kind: 9, switches: {} };

  it.each([...MODULE_TYPES.values()].map((d) => [d.kind, d] as const))("draws %s", (kind, def) => {
    for (const config of [def.defaultConfig?.(), undefined, odd]) {
      const module = { id: "m0", kind, ...(config ? { config } : {}) };
      const stack = <ModuleStack modules={[module]} itemId="x" />;
      const solo = draw(stack);
      expect(solo).not.toContain("FAILED");
      const met = draw(stack, meetEverything);
      expect(met).not.toContain("FAILED");
      if (def.requires) {
        expect(solo).not.toBe(met);
        // each requirement alone, unmet, shows the notice and nothing breaks
        for (const r of def.requires) expect(draw(stack, (s) => unmeet(s, r))).toMatch(/NEEDS|ONLY|NO MISSION OPS HUB|WAITING/);
      }
      if (def.Settings) expect(draw(<def.Settings module={module} itemId="x" setConfig={() => {}} />, meetEverything)).not.toBe("");
    }
  });

  it("lists a panel's modules in its settings, with every module type to add", () => {
    const html = draw(<ModuleListEditor modules={[{ id: "m0", kind: "readouts", title: "HEAD" }]} itemId="x" onChange={() => {}} />);
    expect(html).toContain("HEAD");
    expect(html).toContain("ADD MODULE");
    for (const d of MODULE_TYPES.values()) expect(html).toContain(`value="${d.kind}"`);
  });

  it("every preset uses only module types that exist", () => {
    for (const def of PANEL_TYPES.values()) {
      const mods = def.modulesOf?.({ kind: "panel", id: "x", type: def.type, span: 4 }) ?? [];
      expect(mods.filter((m) => !MODULE_TYPES.has(m.kind)).map((m) => `${def.type}: ${m.kind}`)).toEqual([]);
    }
  });
});

describe("error boundary", () => {
  it("keeps what failed, and tries again when its reset key changes", () => {
    const failed = ErrorBoundary.getDerivedStateFromError(new Error("bad value"));
    expect(failed.error).toBe("bad value");
    const props = { what: "MODULE", children: null };
    expect(ErrorBoundary.getDerivedStateFromProps({ ...props, resetKey: 1 }, { error: "bad value", key: 1 })).toBeNull();
    expect(ErrorBoundary.getDerivedStateFromProps({ ...props, resetKey: 2 }, { error: "bad value", key: 1 })).toEqual({ error: null, key: 2 });
  });
});

describe("commands that need a mod", () => {
  it("disables a custom button whose command needs a mod that isn't installed", () => {
    const stack = <ModuleStack modules={[{ id: "m0", kind: "buttons", config: { items: [{ label: "PRO", cmd: "mj.prograde" }] } }]} itemId="x" />;
    const signal = (s: Services) => s.telemetry.receive({ "p.paused": 0, "a.mods": { mechjeb: false } });
    expect(draw(stack, signal)).toContain('title="NEEDS MECHJEB"');
    expect(draw(stack, (s) => (signal(s), s.telemetry.receive({ "a.mods": { mechjeb: true } })))).not.toContain("NEEDS MECHJEB");
  });
});
