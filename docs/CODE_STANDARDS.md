# Code standards

These are the rules every change to TelemachusUI follows. They keep the code modular: a new feature should mean adding
files and registering them, not editing code that already works. [CLAUDE.md](../CLAUDE.md) has the architecture map and
project context; this file says how to write code that fits into it.

If a rule gets in the way of a good change, change the rule here in the same commit and say why. Don't quietly break it.

## 1. Before you hand work back

Each of these must pass:

1. `npm run typecheck`: no errors.
2. `npm test`: everything passes, including `test/architecture.test.ts`.
3. `npm run lint` (oxlint, `.oxlintrc.json`): no errors, no new warnings. It checks the rules of hooks and effect
   dependencies; a dependency left out on purpose gets a disable comment that says why. (ESLint's TypeScript parser
   doesn't support TypeScript 7, which this project uses.)
4. For a UI change: check it in a browser against `npm run mock`. Click through what you changed and watch the console for
   errors. If KSP is running, it holds the mock's ports: start the mock with `PORT`, `KRPC_PORT` and `JRTI_PORT` set to
   spare ports, and never send test commands to the real game.
5. For a server change (`server/**`, the Vite plugins): restart `npm run dev`. Server code doesn't hot-reload.
6. Report what you checked and what you didn't. "Tested against the mock" is not "tested in KSP".

## 2. Layers

Imports only point down this list:

```
shared  ←  src/core  ←  src/app  ←  src/widgets  ←  src/features  ←  src/layout  ←  src/shell
                     ↖  src/ui (uses only core and shared)
server  →  shared only
```

| Layer | Holds | Must not |
|---|---|---|
| `shared/` | Types and pure logic used by both the browser and the server | Use React, the DOM or Node APIs |
| `src/core/` | Services, links, layout store, storage: plain TypeScript classes and functions | Use React (zustand's `vanilla` store is fine) |
| `src/app/` | Composition root, wiring, hooks, `defineModule` / `definePreset` / `defineSource` | Import a feature |
| `src/ui/` | Components driven only by props | Read services or telemetry |
| `src/widgets/` | Shared components that read services | Know about a specific feature |
| `src/features/<x>/` | One feature: its modules, presets, sources, logic and tests | Import another feature |
| `src/layout/`, `src/shell/` | The grid, the editor, the app frame | Hold feature logic |
| `server/` | Ops hub, fault engine, HTTP plugins | Import anything under `src/` |

`test/architecture.test.ts` enforces this, plus "no import cycles" and "only `core/lib/storage.ts` touches
`localStorage`". When it fails, move the code or add an abstraction. **Never add an exception to the test.**

When two features need the same thing, move it down a layer: types or pure logic go to `shared/` or `src/core/`, a shared
component goes to `src/widgets/` or `src/ui/`. Panel presets that need instrument modules use the helpers in
`src/core/layout/instruments.ts`, never imports from `features/instruments`.

## 3. Extend by adding, not editing

Each kind of change has one place to go. If yours seems to need a new `switch` case or `if` branch in shared code, add a
registry or an interface first.

| To add | Do this |
|---|---|
| A module (one instrument or control inside a panel) | `defineModule` in the feature's `index.ts`, its component in its own file |
| A panel type | `definePreset` listing the modules a new panel starts with |
| A computed value modules can show | `defineSource` in the feature; modules read it as `@<source>.<field>` |
| A feature | A folder under `src/features/` exporting a `FeatureModule`, plus one line in `src/features/index.ts` |
| A feature's own state | A class built with `defineService`, read with `useService` |
| A keyboard control scheme | A `ControlScheme` class (see `features/rover/DriveControl.ts`), listed in the feature's `controlSchemes` |
| A game link | A `RoutableLink` class, a provider in `core/links/providers.ts`, one line in `createServices` |
| A kRPC telemetry key or command | One `register(...)` in `core/links/krpc/telemetryMap.ts` or `commandMap.ts` |
| An ops-hub message | Its type in `shared/ops/protocol.ts` and one handler entry, with its guard, in `server/ops/handlers/` |
| A fault scenario | A scenario file and one `register(...)` in `server/fault/registry.ts` |
| A reaction of one service to another | An event in `core/services/events.ts`, handled in `app/wiring.ts` |

## 4. Saved data is a contract

Players' layouts, settings and the project default (`config/default-ui.json`) outlive the code that wrote them.

- **Never rename** a saved identifier: panel `type`, module `kind`, source id, role id, localStorage key (`mc.*`). Add a new
  one and migrate the old one if you must.
- **Validate everything you read back.** Saved settings come from files, old versions and other people's exports. A module
  or preset with settings has a `parseConfig` that accepts anything and returns a valid config. Use `readJson` /
  `savedSettings` from `core/lib/storage.ts` with a sanitizer.
- **Old layouts must keep working without a migration step.** If the shape changes, read the old shape too (see how presets
  build modules from old `fields`, `feed` and `kind` settings).
- Per-copy state is keyed with `copyKey(ctx)`, so the first module keeps the panel's id and existing saved state.

## 5. Design rules

**Single responsibility.** One class or component does one job. Aim for files under about 150 lines. A component that
also fetches, transforms and formats data should be split into a hook or service, a pure function and a thin component.

**Pure logic in `.ts` files, with tests.** Calculations, parsing, routing rules and state transitions go in plain
functions with no React and no I/O, next to a `*.test.ts`. Components call them. Examples: `features/guido/manual.ts`,
`features/rover/drive.ts`, `shared/config/model.ts`, `server/ops/mission.ts`.

**Depend on interfaces, inject dependencies.** Code depends on `TelemetrySource`, `CommandSink`, `PartsDirectory`,
`GameActions`, `KeyValueStore` and so on, never on `KrpcLink` or `TelemachusLink`. Constructors take what they need
(often as a narrow `Pick<Service, "method">`), so tests can pass fakes. Only `app/services.ts` and
`core/links/providers.ts` construct concrete services and links.

**No module-level mutable state.** No top-level `let`, no singletons, no hidden caches. State lives in a service (one set per
`createServices`) or in React state.
The one exception is a counter that only makes ids unique (`newId` in `shared/config/items.ts`, `newFolderId` in
`switchboard/folders.ts`): nothing reads it back, and tests compare shapes, not ids. A cache that several readers share
(`SharedRequest`, `LastAnswer` in `core/lib/`) belongs to a service or link instance, never to the module.

**No hidden side effects between services.** A service doesn't reach into another to make something happen. It emits an
event, and `app/wiring.ts` decides the reaction.

**Typed configs.** Every `defineModule` / `definePreset` has a config type `C` checked once in `parseConfig`. Don't cast
`Record<string, unknown>` in components.

**Name telemetry values.** Read values by key (`useNamedTelemetry`, `WithValues`), not by position in an array.

## 6. Optional mods

Telemachus is the only required mod. Everything else is optional, and the UI must work without each of them: kRPC, JRTI,
MechJeb, Kerbalism, HullCameraVDS / VesselView, KSPCommunityPartModules / kOS, and DLC content.

- **Declare it.** A module that can't work without a mod lists it in `requires` (`"krpc"`, `"jrti"`, `"mod:mechjeb"`…). The
  layout then shows why the module is missing instead of drawing it. A missing mod never throws, blanks the page or leaves a
  spinner.
- **Degrade rather than disable.** If part of a module works without the mod, show that part and say what's missing (the
  maps draw bodies without kRPC; the camera panel shows Telemachus cameras without JRTI).
- **Detect, then stop asking.** Detect a mod read through Telemachus from `a.mods` (`modInstalled` in
  `core/api/mods.ts`). Detect a kRPC-side mod by a call failing: catch it once and stop calling (as the parts reader does
  for `Part.tag`).
- **Explain commands before they're pressed.** A control whose command needs a missing mod is disabled, with the reason as
  its tooltip (`modForCommand`), not NAKed after the press.
- **Stop the background work.** Polling that depends on a mod stops when the mod isn't there.
- **Test both cases.** `test/panels.test.tsx` draws every module with each requirement unmet and met. Async paths that
  depend on a mod get a services test against the failing fake kRPC in `test/fakes.ts`.

## 7. React and zustand

- **Never call a hook after `&&`, `?:` or an early `return`.** This crashed RETRO once. When the set of hooks can change,
  give each variant its own component (as `WithValues` does for sources).
- **Selectors return stable values.** Don't return `?? []`, `?? {}` or a freshly built object or array from a zustand selector:
  that causes an infinite render loop. Use a module-level constant (`const NONE: string[] = []`) or `useMemo`.
- **Buttons:** `PushButton` is `type="button"`. To submit a form, use a real `<button type="submit">`.
- **Commands go through `CommandService`** (`useSend`, `useSignal().canCommand`) so the role gate and the command log apply.
  Only high-rate stick and wheel input may use `session.run` directly.
- **Panels draw contents only.** The layout draws the frame, title plate and edit tools (`PanelFrame`). Modules render
  inside a `display: contents` wrapper, each behind its own `Gates` and error boundary. Declare `requires` (`"ops"`, `"simsup"`,
  `"krpc"`, `"mod:<name>"`) instead of checking inside the component.
- **Styles:** a component's look goes in `src/ui/theme.css` as named classes; layout helpers and the `u-<property>-<value>`
  utilities (what used to be fixed inline styles) are in `src/ui/styles.css`. Use inline `style={{}}` only for values
  worked out at runtime (a gauge's width, a grid span).

## 8. Server

- The hub (`server/ops/hub.ts`) is transport only: sockets, broadcasting, timers. What a message does and who may send it
  belongs in `server/ops/handlers/`. Keep refusal texts stable; the UI and tests rely on them.
- Only the game PC may change the project default layout or the roles. Check with `isLocalRequest(req)`. A request that came
  through a tunnel or proxy is never local.
- The fault engine reaches the game only through the `GameActions` port. Scenarios are pure apart from that port, and their
  tests use a fake game.
- Relays (`server/http/`) check their parameters strictly (`isHostPort`) before using them in an outgoing request.

## 9. Tests

- Every pure module has a `*.test.ts` next to it.
- Every new module and preset is drawn by `test/panels.test.tsx` automatically: with defaults, with broken settings, and both
  without and with the ops hub. Keep that test passing; don't skip a type.
- Tests across services use `test/fakes.ts` (`fakeServices`, `FakeLink`, `joinHub`) instead of real sockets.
- Integration tests that start real local servers (kRPC mock, ops hub) use their own ports, not 8085, 50001 or 8080.
- A bug fix comes with a test that fails without the fix, when the bug can be reproduced outside a browser.

## 10. Comments and naming

- Doc comments say **why** and what a caller must know (units, ranges, when something is null). Don't restate the code.
- When you move or rename something, update comments and docs that mention the old path or name.
- Units go in the name or the doc comment: `periodMs`, `/** metres */`.
- Names follow the existing vocabulary: *panel*, *module*, *preset*, *source*, *feature*, *service*, *link*,
  *switchboard*, *role*.

## 11. Documentation and commits

- A change that adds a feature or changes how something works updates the matching guide in `docs/` (USER_GUIDE,
  MISSION_OPS, MULTIPLAYER, CAMERAS, DEVELOPMENT), and `CLAUDE.md` if the architecture or a convention changed.
- **Commit only when the owner asks.** Then make one commit per topic. Each commit must type-check, pass the tests and
  build on its own.
- Commit messages: a short imperative subject ("Add a data-link dropdown to every data-link field"), then a body that
  explains what changed and why. Put mechanical moves and renames in their own commit, separate from changes in behaviour,
  so history follows the files.
