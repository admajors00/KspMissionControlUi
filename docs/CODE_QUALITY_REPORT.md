# Code quality report: SOLID, maintainability, modularity

*Reviewed 2026-12-14 against the working tree on `main` (including uncommitted mission-ops work). About 14,000 lines of TypeScript/TSX in `src/`, `server/` and `mock/`.*

> **Status, 2026-12-15: phases 1 to 4 are implemented.** The findings below describe the code *before* that, so their file links point
> at paths that no longer exist. For the current structure see the architecture map in [CLAUDE.md](../CLAUDE.md).
>
> **Done differently:**
> - The layer rules and the import-cycle check are a test (`test/architecture.test.ts`) instead of ESLint rules.
> - Component tests render on the server with fake services, so there's no jsdom or Testing Library. They cover drawing, not clicks.
> - The feature list is `src/features/index.ts`, not `app/features.ts`, so `app/` never imports a feature.
> - Features don't seed `defaultTabs`: `config/default-ui.json` already holds the default layout.
> - No path aliases; `shared/` is reached by relative imports.
>
> **Still open:** ESLint itself, M3 (inline styles) and M5 (splitting the mock server).

## 1. Summary

The codebase is better than its README disclaimer suggests. The **game-link layer** and the **fault engine** are textbook SOLID: small interfaces, a composition root, pure policy functions, registries you extend without editing, and injected test doubles. The **panel registry** and the **pure config model** make the UI data-driven.

The weaknesses sit in the **application layer between links and UI**: the Zustand state modules, and a few large React components. There, modules reach each other through global singletons, one store holds about seven responsibilities, and several features (control schemes, link settings, ops messages) are built so that adding one more means editing several existing files.

| Area | Grade | One-line verdict |
|---|---|---|
| Link layer (`src/links/`) | **A** | Clean interfaces, composition root, routing policy as pure functions, registries for kRPC keys and commands. |
| Fault engine (`server/fault/`) | **A** | Scenario strategy plus registry, `GameActions` port with a fake for tests, injected clock and RNG. |
| Layout/config model (`src/config/`, `src/panels/registry.tsx`) | **B+** | Pure, tested model and a data-driven panel registry; panel config is untyped. |
| State layer (`src/state/`) | **C** | Module-level singletons, service locator (`getHub()`), a "god store", cross-store side effects. |
| UI components (`src/App.tsx`, `src/ui/`, `src/consoles/`) | **C+** | Good primitives; several 200–680-line files mixing many concerns; positional telemetry indexing; 143 inline styles. |
| Ops hub (`server/ops/`) | **B−** | Good DI, but one growing `switch` for every message type. |
| Tooling | **B−** | Strict TS, 114 passing tests, clean typecheck; no linter config, no module-boundary checks, no component tests. |

**Verdict:** a solid core with a tangled middle. You don't need a rewrite. The steps in §5 introduce a **feature-module** structure and a **services container**, so that most future features become "add a folder and register it" instead of "touch six files".

---

## 2. Strengths to preserve

These are the patterns the rest of the codebase should copy.

1. **Segregated link interfaces.** [`src/links/types.ts`](../src/links/types.ts) splits the link contract into `TelemetrySource`, `CommandSink`, `LinkStatus` and `CraftDirectory` (ISP). Consumers depend on these, not on concrete classes (DIP).
2. **Composition root.** [`src/links/hub.ts`](../src/links/hub.ts) is the only place that constructs `TelemachusLink` and `KrpcLink`.
3. **Policy separated from mechanism.** [`src/links/routing.ts`](../src/links/routing.ts) holds the routing rules as pure functions; [`LinkRouter`](../src/links/LinkRouter.ts) applies them. Both are tested on their own.
4. **Registries that are open for extension.** [`telemetryMap.ts`](../src/links/krpc/telemetryMap.ts) and [`commandMap.ts`](../src/links/krpc/commandMap.ts): supporting a new key or command over kRPC takes one `register(...)` call, and `KrpcLink` never changes.
5. **Facade over cohesive parts.** [`KrpcLink`](../src/links/krpc/KrpcLink.ts) delegates to `KrpcConnection`, `CraftTracker`, `KrpcTelemetry` and `KrpcCommands`, and each of those has one job.
6. **Fault scenarios as strategies.** [`server/fault/types.ts`](../server/fault/types.ts) defines `Scenario` and the `GameActions` port; [`registry.ts`](../server/fault/registry.ts) registers them. `FaultEngine` takes its clock and RNG as constructor options, so tests are deterministic.
7. **Pure, tested domain logic.** Navball maths, attitude maths, drive ramps, the config model, folders and routing are all pure functions with unit tests.
8. **Strict TypeScript** with `noUnused*`; the typecheck is clean and all 114 tests pass.

---

## 3. Findings by principle

Each finding gives the **evidence**, why it hurts **extensibility**, and the **fix**. §5 orders the fixes into a roadmap.

### 3.1 Single Responsibility

#### S1. `state/store.ts` is a god module (high)
[`src/state/store.ts`](../src/state/store.ts) holds seven responsibilities:

| Responsibility | Where |
|---|---|
| Connection lifecycle (create and tear down the hub, wire listeners) | `connect()`, `disconnect()` |
| Settings persistence (host, rate, kRPC) | `LS_HOST`, `LS_RATE`, `saveKrpcSettings` |
| Default-host discovery | `defaultHostPort()`, `servedByTelemachus` |
| Telemetry cache | `values`, `onValues()` |
| Chart history recording, including revert/quickload detection | `history`, `trackHistory`, `lastUT` |
| Command uplink, permission check and Telemachus status-code interpretation | `send()` |
| Command log | `addLog`, `patchLog` |
| React hooks | `useTelemetry`, `useNum`, `useSignal` |

**Impact:** each of these changes for a different reason, and every console imports this file (25 importers). A change to logging or to the permission rule touches the module everything depends on.

**Fix:** split it into focused services (see §4.2): `ConnectionManager`, `TelemetryCache`, `HistoryRecorder`, `CommandService` (with a pluggable result interpreter and pre-send guards), `CommandLog`, and `SettingsRepository`. Keep the hooks as thin adapters over these services.

#### S2. `App.tsx` holds the whole shell (medium)
[`src/App.tsx`](../src/App.tsx) (400 lines) defines `App`, `TabBar` (with its own drag-and-drop protocol), `EditKeys`, `TopBar`, `StatusBar`, `HotKeys` and `ConnectDialog`. `ConnectDialog` knows the settings of **three** links (Telemachus, kRPC, JRTI) and calls `connect()` and `setJrtiSettings()` directly.

**Fix:** move each component into `src/shell/`. Make the connect dialog render a list of **link settings sections** contributed by each link module (see O3).

#### S3. Large multi-concern components (medium)
- [`src/ui/switchboard.tsx`](../src/ui/switchboard.tsx): `Switchboard` is a ~200-line render covering totals, sort toolbar, folder CRUD, drag-and-drop and the transfer form.
- [`src/ui/editor.tsx`](../src/ui/editor.tsx) (677 lines): eight components, including palette, item settings, send-to, tab settings, roles dialog and import/export.
- [`src/ui/camera.tsx`](../src/ui/camera.tsx) (388 lines): preferences persistence, source cycling, stream view, snapshot view and zoom.

**Fix:** one component per file in a folder (`ui/switchboard/{Switchboard,TotalsBar,SortToolbar,FolderSection,PartCard,TransferForm}.tsx`). Move stateful logic into hooks (`useFolderEditing`, `useCameraPrefs`) so it can be unit-tested without rendering.

#### S4. `vite.config.ts` contains server code (low)
[`vite.config.ts`](../vite.config.ts) (163 lines) defines two HTTP relays and the config REST endpoints inline.

**Fix:** move each into `server/http/cameraRelay.ts`, `server/http/jrtiRelay.ts` and `server/http/configEndpoints.ts`, each exporting a Vite `Plugin`. The config file then only composes them, and the handlers can be unit-tested with a fake `req`/`res`.

### 3.2 Open/Closed

#### O1. Adding a third game link means editing the router, hub, store and shell (high)
- `LinkRouter`'s constructor takes exactly `(telemachus, krpc)`.
- `Route` is the literal union `"krpc" | "telemachus" | "none"` ([`routing.ts`](../src/links/routing.ts)).
- `KrpcLike = Pick<KrpcLink, ...>` depends on the **concrete** class ([`LinkRouter.ts:5`](../src/links/LinkRouter.ts#L5)).
- `LinkCapabilities` is declared in `KrpcLink.ts`, not in `types.ts`.
- The store has the fields `link`, `krpcLink`, `krpcError`, and `TopBar` hard-codes one lamp per link.

A kOS link, a replay/recorder link for debriefs, or a second Telemachus instance would touch all of these files.

**Fix:**
```ts
// links/types.ts
export interface LinkCapabilities { providesKey(k: string): boolean; providesCommand(c: string): boolean; isActiveOnlyCommand(c: string): boolean; }
export interface RoutableLink extends GameLink, Partial<LinkCapabilities> {
  /** Lower = asked first. */ priority: number;
  /** Sees only KSP's active craft (Telemachus) vs. any followed craft (kRPC). */ scope: "active-craft" | "followed-craft";
}
// LinkRouter takes RoutableLink[]; Route becomes the link's name (string) | "none".
```
Generalize `routeKey`/`routeCommand` to "the first link by priority that provides it and can serve the followed craft". Store link states as `Record<string, { state: LinkState; error: string | null }>`, and render the top-bar lamps by mapping over it.

#### O2. Keyboard control schemes are hard-wired (medium)
[`state/manual.ts`](../src/state/manual.ts) and [`state/drive.ts`](../src/state/drive.ts) each implement the same loop: key capture, `isTyping`, held-key set, ramp toward a target, a 100 ms tick, release on disarm. They coordinate through `isScheme("flight")` checks and the shared `controlScheme` store. A third scheme (for example docking, or plane trim) would copy the loop again and add more `isScheme` checks to both existing files.

**Fix:** a strategy interface and one generic controller:
```ts
export interface ControlSchemeDef<S> {
  id: string;
  keys: ReadonlySet<string>;
  initial: S;
  /** Pure: held keys + modifiers + UI inputs → next output. */
  step(state: S, input: { held: string[]; fine: boolean }): S;
  /** Send the output; may skip if unchanged. */
  send(out: S, cmd: CommandService): Promise<void>;
  release(cmd: CommandService): Promise<void>;
}
// One useKeyboardControl(registry) hook owns capture, arming, the tick and exclusivity.
```
The existing pure functions (`keyTargets`, `stepToward`, `driveTargets`, `stepDrive`, `cruiseThrottle`) slot straight into `step`.

#### O3. Link settings are hard-coded in the connect dialog (medium)
See S2. Each link (Telemachus, kRPC, JRTI cameras) should export a settings descriptor:
```ts
export interface LinkSettingsSection<T> { id: string; title: string; load(): T; save(v: T): void; Form: (p: { value: T; onChange(v: T): void }) => ReactNode; }
```
The dialog then iterates the registered sections.

#### O4. The ops hub grows by `switch` (medium)
[`server/ops/hub.ts`](../server/ops/hub.ts) `onMessage` and `onSimSup` are `switch` statements that mix authorization (`canLead`, `perms().simsup`, `c.local`), validation and behavior. On the client, [`state/ops.ts`](../src/state/ops.ts) exports about 20 one-line `opsX`/`simX` senders. Every new message touches `protocol.ts`, the hub and `ops.ts`.

**Fix:** a typed handler table with declarative guards:
```ts
type Guard = "joined" | "lead" | "simsup" | "local";
interface Handler<M extends ClientMsg> { guards: Guard[]; handle(ctx: HubContext, client: Client, msg: M): void | Promise<void>; }
const handlers: { [T in ClientMsg["t"]]?: Handler<Extract<ClientMsg, { t: T }>> } = { ...rosterHandlers, ...pollHandlers, ...simsupHandlers };
```
The hub keeps only transport, guard checks and broadcast. On the client, replace the senders with one typed `sendOps(msg: ClientMsg)` (or generate them from the table).

#### O5. Panel feature gates are repeated in `render` (low)
[`panels/registry.tsx`](../src/panels/registry.tsx) wraps nine panels by hand in `<OpsGate>` or `<SimSupGate>`, and kRPC-only panels check `krpcLink` inside themselves (for example `Switchboard`).

**Fix:** add a declarative `requires?: ("ops" | "simsup" | "krpc")[]` to `PanelTypeDef`, and let `PanelView` in [`grid.tsx`](../src/ui/grid.tsx) apply the matching gate once.

### 3.3 Liskov Substitution

Mostly fine: `LinkRouter`, `TelemachusLink` and `KrpcLink` are interchangeable behind `TelemetrySource`/`CommandSink`.

#### L1. `Panel` changes behavior depending on context (low)
[`ui/components.tsx`](../src/ui/components.tsx) `Panel` draws a full frame normally, but only its contents inside the grid's `ItemChrome` context. `Switchboard` still passes `className={span-…}` and `hazard`, which are then ignored. A component that silently ignores half its props is a substitution trap.

**Fix:** split it into `PanelFrame` (frame, title, rivets; used by the grid and `Kit`) and plain content components. Registered panels render content only.

### 3.4 Interface Segregation

#### I1. Panel config is `Record<string, unknown>` (medium)
`PanelItem.config` is untyped, so each panel type casts by hand (`fieldsOf`, `boardOf`, `typeof item.config?.feed === "string"`). The `Settings` props are untyped as well.

**Fix:** make the definition generic and own its parsing:
```ts
export interface PanelTypeDef<C = void> {
  type: string; title: string; category: Category; span: number;
  parseConfig?(raw: unknown): C;            // sanitizes; replaces fieldsOf/boardOf
  defaultConfig?(): C;
  render(props: { item: PanelItem; config: C }): ReactNode;
  Settings?(props: { config: C; setConfig(patch: Partial<C>): void }): ReactNode;
}
```
`grid.tsx` calls `parseConfig` once, so each panel receives a typed config.

#### I2. Telemetry hooks return positional arrays (medium)
`useTelemetry([...9 keys])` returns an array that consoles index by position: in [`Eecom.tsx`](../src/consoles/Eecom.tsx), `n[5]` is EC, `n[7]` is crew and `v[3]` is part name. Reordering or inserting a key silently shows the wrong value, and the type system can't catch it.

**Fix:** add a named variant and migrate panels to it gradually:
```ts
const t = useTelemetryRecord({ ec: resource("ElectricCharge"), ecMax: resourceMax("ElectricCharge"), crew: K.crewCount });
t.ec // number | undefined
```

### 3.5 Dependency Inversion

#### D1. Service locator and module singletons (high)
- `store.ts` keeps `let hub` at module level and exposes it through `getClient()`, `getHub()` and `getCraftDirectory()`.
- [`state/parts.ts:43`](../src/state/parts.ts#L43) reaches through the hub to a **concrete** link: `getHub()?.krpc?.parts()` (a Law of Demeter violation, and it depends on `KrpcLink`'s shape).
- `ops.ts`, `cameras.ts`, `parts.ts`, `drive.ts` and `manual.ts` each keep module-level `let ws`, `timer`, `watchers`, `inflight` and `lastSent`.
- Consoles import `send` and `useTelemetry` straight from the store module.

**Impact:** you can't run two instances (for example a "replay" view next to live), you can't render a panel in a test or in `#/kit` with fake telemetry, and lifecycles are implicit. `stopOpsForTests()` exists only because of this.

**Fix:** a **services container**, built in one composition root and provided through React context:
```ts
export interface Services {
  telemetry: TelemetryCache & TelemetrySource;
  commands: CommandService;
  craft: CraftDirectory | null;
  parts: PartsDirectoryProvider;      // hides which link supplies parts
  storage: KeyValueStore;             // localStorage, or memory in tests
  ops: OpsClient;
  events: EventBus;
}
const ServicesContext = createContext<Services | null>(null);
export const useServices = () => useContext(ServicesContext)!;
```
Hooks like `useTelemetry` read from `useServices()`. Tests and `Kit` wrap panels in a provider with fakes. Pollers and sockets become classes with `start()`/`dispose()` owned by the container, not module globals.

#### D2. Cross-store side effects are hidden in leaf modules (medium)
- `ops.ts` disarms the keyboard (`setArmed(false)` from `manual.ts`) when a role loses COMMAND.
- `ops.ts` subscribes to part actions from `parts.ts`.
- `ops.ts` reads craft names from `useMC`.
- `permission.ts` exists only to break an import cycle (its own comment says so).

These rules ("losing command disarms the keyboard", "part actions go to the mission log") are real application policies, but they are buried in whichever module happened to need them.

**Fix:** keep stores as leaves and put the reactions in one place: `src/app/wiring.ts` (or `start()` hooks on feature modules), using a small typed event bus:
```ts
events.on("role.changed", ({ mayCommand }) => { if (!mayCommand) keyboard.disarm(); });
events.on("part.action", (a) => ops.send({ t: "action", ...a }));
```

### 3.6 Other maintainability issues

| # | Issue | Evidence | Fix |
|---|---|---|---|
| M1 | **Duplicated helpers** | `isTyping`-style checks in 6 places; private `fmt` in `manual.ts`, `drive.ts` and `switchboard.tsx`; `try { localStorage… } catch {}` in 11 files | `lib/dom.ts` (`isTypingTarget`), formatters in `ui/format.ts`, and `lib/storage.ts` with `persisted<T>(key, fallback, sanitize)` |
| M2 | **Duplicated domain data** | Body radii appear in both [`api/bodies.ts`](../src/api/bodies.ts) (`BODIES`) and [`state/drive.ts`](../src/state/drive.ts) (`BODY_RADIUS`); resource lists are hard-coded in `Booster.tsx` and `switchboard.tsx` | One `domain/` module per concept (`bodies.ts`, `resources.ts` with display short names) |
| M3 | **Inline styles** | 143 `style={{…}}` in `src/`, plus one 769-line `theme.css` | Move to classes, colocate CSS per component (`Switchboard.css` or CSS modules), keep `theme.css` for tokens |
| M4 | **Shared client/server code lives in `src/`** | `server/` imports `src/ops/protocol`, `src/ops/roles`, `src/parts/types`, `src/config/model` | Move the code both sides use into `shared/`, and forbid `server → src/ui|state` imports (see M6) |
| M5 | **Mock server monolith** | [`mock/server.ts`](../mock/server.ts) (619 lines): physics, a `read()`/`act()` `switch` over every key, HTTP, cameras and WebSocket, with mutable module state `s` | Split into `mock/sim/physics.ts`, `mock/telemachus/keys.ts` (a key table like `telemetryMap`) and `mock/http.ts`. Lower priority: it's a dev tool. |
| M6 | **No lint or boundary enforcement** | `eslint-disable` comments exist, but there is no ESLint config | Add ESLint with `react-hooks`, `import/no-cycle` and `no-restricted-imports` layer rules (or `dependency-cruiser`) so the architecture can't drift |
| M7 | **Tests cover logic, not UI wiring** | 19 test files, all pure or integration; no component tests | After D1, add `@testing-library/react` tests that render panels with fake services. Start with `Switchboard` and the shell. |
| M8 | **Lifecycles are implicit** | Reference-counted pollers through module `watchers` counters in `parts.ts` and `cameras.ts` | A shared `createPolledResource({ fetch, intervalMs })` utility that handles ref-counting, inflight and dispose |

---

## 4. Target architecture

### 4.1 Folder layout (feature modules)

```
shared/                      code used by client and server (no React, no DOM)
  ops/protocol.ts, ops/roles.ts, parts/types.ts, config/model.ts, domain/{bodies,resources}.ts
src/
  core/                      framework-free application services
    links/                   (today's src/links, generalized per O1)
    services/                TelemetryCache, CommandService, CommandLog, HistoryRecorder, ConnectionManager
    lib/                     storage.ts, events.ts, polling.ts, dom.ts
  app/
    composition.ts           builds Services (the only `new` of concrete classes)
    ServicesProvider.tsx     React context + useServices()
    wiring.ts                cross-feature reactions (D2)
    features.ts              the list of enabled FeatureModules
  shell/                     App, TopBar, TabBar, StatusBar, ConnectDialog, HotKeys
  layout/                    grid, editor/, panel registry (aggregates feature panels)
  ui/                        design-system primitives only (Lamp, SevenSeg, Gauge, PanelFrame…)
  features/
    booster/   { index.ts, panels/*.tsx, hooks.ts }
    guido/     { index.ts, panels/*.tsx, flightScheme.ts }
    rover/     { index.ts, panels/*.tsx, driveScheme.ts }
    switchboard/ ...
    mission-ops/ ...
    simsup/ ...
server/
  http/        relays and config endpoints as Vite plugins
  ops/         hub (transport) + handlers/*
  fault/       unchanged
```

**Dependency rule:** `features → app/ui/core/shared`, `shell/layout → app/ui/core`, `core → shared`, `server → shared`. A feature never imports another feature; features talk through `Services` and events.

### 4.2 The feature module contract

This one interface is what makes future features cheap to add:

```ts
// src/app/feature.ts
export interface FeatureModule {
  id: string;
  /** Panels this feature adds to the palette. */
  panels?: PanelTypeDef<any>[];
  /** Keyboard control schemes (flight, drive, …). */
  controlSchemes?: ControlSchemeDef<any>[];
  /** Sections in the LINK dialog. */
  linkSettings?: LinkSettingsSection<any>[];
  /** Default tabs to seed a fresh layout with. */
  defaultTabs?: TabDef[];
  /** Background work (pollers, subscriptions); returns a disposer. */
  start?(services: Services): () => void;
}

// src/app/features.ts
export const FEATURES: FeatureModule[] = [flight, capcom, booster, guido, fido, eecom, retro, inco, rover, surgeon, switchboard, missionOps, simsup];
```

The panel registry becomes `FEATURES.flatMap(f => f.panels ?? [])`. `App` starts each feature's `start()` and disposes it on unmount.

### 4.3 What "add a feature" looks like afterwards

| To add… | Today you edit | After refactor |
|---|---|---|
| A new panel | console file + `registry.tsx` (+ gate wrapper) | one file in `features/x/panels/` + one line in `features/x/index.ts` |
| A new kRPC key or command | `telemetryMap.ts`/`commandMap.ts` *(already good)* | same |
| A new fault scenario | scenario file + `registry.ts` *(already good)* | same |
| A new game link | `routing.ts`, `LinkRouter.ts`, `hub.ts`, `store.ts`, `App.tsx` (lamp + dialog) | a `RoutableLink` class + a `LinkSettingsSection` + one line in `composition.ts` |
| A new keyboard scheme | copy `manual.ts`/`drive.ts`, add `isScheme` checks to both | one `ControlSchemeDef` in its feature |
| A new ops message | `protocol.ts` + hub `switch` + `ops.ts` sender | `protocol.ts` + one handler entry |
| A new cross-feature reaction | whichever store imports the other | one `events.on(...)` in `wiring.ts` |

---

## 5. Refactoring roadmap

Each phase leaves the app working and the tests green, so you can stop after any phase. Do them in order: later phases depend on earlier ones.

### Phase 0: guard rails (½ day)
1. Add ESLint (`typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-import`) with `import/no-cycle`, and add `"lint"` to `package.json`.
2. Add `@testing-library/react` and `jsdom` (as a per-file environment) for later component tests.
3. Commit the current working tree first, so every refactor step is a reviewable diff.

### Phase 1: low-risk cleanups (1–2 days)
1. **M1:** create `src/core/lib/storage.ts` and migrate the 11 `localStorage` sites; create `isTypingTarget` and the shared formatters.
2. **M2:** remove `BODY_RADIUS` and use `BODIES[name].radius`; move the resource lists and short names to `domain/resources.ts`.
3. **I2:** add `useTelemetryRecord` and migrate the consoles that index by position (`Eecom`, `Booster`, `Fido`, `Guido` first).
4. **S4:** move the relays and config endpoints out of `vite.config.ts` into `server/http/`.
5. **M4:** move the shared types to `shared/` and add `tsconfig` path aliases (`@shared/*`).

### Phase 2: services container (2–4 days; the key step)
1. Define `Services` (§3.5 D1) and `ServicesProvider`.
2. Split `store.ts` into `TelemetryCache`, `HistoryRecorder`, `CommandLog`, `CommandService` and `ConnectionManager` (S1). Keep the old exported functions as thin wrappers over a default instance during the migration, so the consoles keep compiling.
3. Add `PartsDirectoryProvider` to the hub so that `parts.ts` stops reaching into `krpc` (D1).
4. Turn the module-level pollers and sockets (`parts.ts`, `cameras.ts`, `ops.ts`) into classes with `start`/`dispose`, built on `createPolledResource` (M8).
5. Add `wiring.ts` plus a typed event bus; move the "disarm on role loss" and "part action → mission log" rules into it; delete `permission.ts` if it's no longer needed (D2).
6. Write the first component tests (`Switchboard` with a fake `PartsDirectory`).

### Phase 3: feature modules (2–3 days)
1. Create `FeatureModule` (§4.2) and `features.ts`.
2. Move each console file into `features/<name>/`, one panel per file, and give each feature an `index.ts` that exports its panels.
3. Make `PanelTypeDef` generic with `parseConfig` (I1) and `requires` (O5). The registry aggregates `FEATURES`.
4. Split `Panel` into `PanelFrame` plus content (L1).
5. Split `App.tsx` into `shell/` (S2) and the big components into folders (S3).
6. Add `no-restricted-imports` rules enforcing the dependency rule in §4.1.

### Phase 4: extension points (2–3 days)
1. **O1:** generalize `LinkRouter` to `RoutableLink[]` with priority and scope; move `LinkCapabilities` to `types.ts`; store link states as a record and render the top-bar lamps from it.
2. **O3:** `LinkSettingsSection` for Telemachus, kRPC and JRTI; the connect dialog iterates them.
3. **O2:** `ControlSchemeDef` and a single `useKeyboardControl`; port flight and drive onto it.
4. **O4:** an ops-hub handler table with guards; a typed `sendOps` on the client.

### Phase 5: polish (ongoing)
- **M3:** replace inline styles with classes while touching each component.
- **M5:** split the mock server when you next add mock keys.
- Raise component-test coverage on the shell and editor.

---

## 6. Rules for new code

Until the refactor lands, new code should follow these rules so the debt doesn't grow:

1. **Depend on interfaces from `links/types.ts`,** never on `KrpcLink` or `TelemachusLink`, and never on `getHub()`.
2. **One component per file,** and nothing over about 150 lines. Pull state logic into a hook, and pure logic into a `.ts` file with a test.
3. **No positional telemetry arrays** in new panels: name the values.
4. **No new module-level `let` state.** Put it in a store or a class with `dispose()`.
5. **No store imports another store to cause a side effect.** Emit an event, and wire the reaction in one place.
6. **No raw `localStorage`.** Go through the storage helper with a sanitizer.
7. **Register, don't edit.** If adding a variant means touching a `switch` or an `if` chain in shared code, add a registry or strategy first (the kRPC maps and fault scenarios are the model).
8. **No inline `style={{}}`** for anything but values computed at runtime.
