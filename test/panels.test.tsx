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
import { PANEL_TYPES, titleOf } from "../src/layout/registry";
import { TabView } from "../src/layout/TabView";
import { fakeServices, joinHub } from "./fakes";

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
    const configs = [def.defaultConfig?.(), undefined, { fields: "nonsense", board: 7, feed: null, switches: {}, text: 3 }];
    for (const config of configs) {
      const item: PanelItem = { kind: "panel", id: "x", type, span: def.span, config };
      const { Settings } = def;
      const panel = <PanelContents item={item} />;
      const solo = draw(panel);
      const joined = draw(panel, joinHub);
      if (def.requires) expect(solo).not.toBe(joined);
      if (Settings) expect(draw(<Settings item={item} setConfig={() => {}} />, joinHub)).not.toBe("");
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
