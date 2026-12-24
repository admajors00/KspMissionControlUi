# TelemachusUI — notes for Claude

A NASA-style **Mission Control** web UI for Kerbal Space Program (React 19 + Vite + TypeScript + zustand). It's a fun
project for playing KSP with friends, each person on their own console (FLIGHT, CAPCOM, EECOM…). The owner plays on
**Windows**; KSP is installed at
`C:\Program Files (x86)\Steam\steamapps\common\Kerbal Space Program\GameData`.

The README is a short intro (features, setup, mod dependencies, screenshots); the user guides are in `docs/` (USER_GUIDE, MISSION_OPS, MULTIPLAYER, CAMERAS, DEVELOPMENT). This file is the
working context: how things fit, conventions, and what's still open. **Follow [docs/CODE_STANDARDS.md](docs/CODE_STANDARDS.md) for every change.**

## Run, test, build

```
npm run dev        # Vite dev server on :5173, listens on all interfaces. Also hosts the ops hub (/__ops) and config endpoints (/__config/*)
npm run mock       # fake KSP: Telemachus :8085, kRPC :50001, JRTI :8080 (use instead of the game)
npm test           # vitest (unit + integration; the hub/kRPC integration tests start real local servers)
npm run typecheck  # tsc -b
npm run lint       # oxlint (.oxlintrc.json): rules of hooks, effect dependencies
npm run build      # typecheck + vite build
npm run package    # build + scripts/package.mjs: a static build that Telemachus itself can serve (no Node for players)
```

- **Server-side code does not hot-reload.** `server/**` and the Vite plugins load once, so after changing them restart `npm run dev`.
- Before handing work back, run `npm test`, `npm run typecheck` and `npm run lint`. For UI changes, also check them in the browser against `npm run mock`. If KSP itself is running it holds the same ports: move the mock with `PORT`, `KRPC_PORT` and `JRTI_PORT`, and don't send test commands to the real game.
- The user commits manually. Make each topic its own commit, and **commit only when asked**.

## How it talks to the game

Three independent links, all from the **browser** to the game PC:

| Link | Mod | Port | Used for |
|---|---|---|---|
| Telemachus WebSocket `/datalink` | Telemachus Reborn | 8085 | telemetry keys (`v.altitude`…) and commands (`f.stage`, `f.sas[true]`…) |
| kRPC WebSockets (protobuf) | kRPC 0.8 (`@krpc-org/krpc`) | 50001 | any craft (not only the active one), rover driving, **per-part** control, the fault engine |
| JRTI MJPEG | JustReadTheInstructions | 8080 | live Hullcam video |

- `src/core/links/`: `LinkRouter` routes each telemetry key and command to whichever link can serve it (kRPC maps in `krpc/*Map.ts`). `providers.ts` is the only file that names the concrete link classes; `GameSession` (`src/core/services/`) owns the links and reconnects.
- Abilities beyond telemetry and commands are optional link interfaces in `core/links/types.ts` (`CraftDirectory`, `TargetDirectory`, `OrbitDirectory`, `SurfaceDirectory`), found through `GameSession` (`craftDirectory()`, `orbits()`, `surface()`…). kRPC offers them all.
- kRPC and JRTI default to the same host as Telemachus. Opened from another PC, the defaults point at the PC that served the page (`defaultHostPort()` in `src/core/links/host.ts`).
- Camera list and JRTI go through relays in `server/http/` (CORS). `ksp/GameData/TelemachusHullcamFix` holds ModuleManager patches for Telemachus + HullCameraVDS (camera list, backwards feeds).

## Architecture map

```
shared/         used by browser and server: ops/ (protocol, roles), parts/ (model, kRPC reader), krpc/, domain/ (bodies, resources, kepler, orbit: elements and ground track, state: positions, velocities and burns), config/model.ts (layout model)
src/core/       no React: api/ (keys, protocol), links/, cameras/, layout/ (LayoutStore, factory layout builtin.ts, migration, modules.ts, instruments.ts), lib/ (storage, events, polling),
                services/ (GameSession, CommandService, CommandGate, TelemetryCache, PartsService, OpsClient, KeyboardControl…)
src/app/        services.ts (createServices: the composition root), wiring.ts (startApp, reactions between services), hooks.ts, panel.tsx (definePreset), module.tsx (defineModule), sources.tsx (defineSource, WithValues), feature.ts (FeatureModule)
src/ui/         plain components: props in, no services. src/widgets/: components that read services (charts, system toggles, event log)
src/features/   one folder per feature: index.ts (its FeatureModule: modules, presets, sources), a file per widget, its pure logic and tests. index.ts lists them all.
                instruments/ holds the general-purpose modules (readouts, list, chart, gauges, dial, lamps, switches, buttons, rotary, fader, text) and their ItemTable editor
src/layout/     panel / module / source registries (from the features), TabView (drag/drop/resize), PanelContents, modules/ (ModuleStack, ModuleListEditor), editor/ (edit bar + dialogs)
src/shell/      App, top bar, tab bar, status bar, LINK / craft / join dialogs, shortcuts
server/ops/     OpsHub (WebSocket /__ops: transport only), handlers/ (one entry per message, with its guard), GameConnection, Mission (pure state)
server/fault/   fault engine: Scenario registry, scenarios/*, GameActions port, KrpcGame adapter (its own kRPC connection)
server/http/    Vite plugins: camera and JRTI relays, /__config endpoints, ops hub, game gateway
server/config/  read/write config/default-ui.json, isLocalRequest() (game-PC detection)
config/         default-ui.json: the project default layout (tabs) and roles. Written by the UI from the game PC
mock/           mock Telemachus, kRPC (krpc.ts + krpcWorld.ts with craft and a parts simulation in parts.ts) and JRTI
test/           tests across modules: architecture.test.ts (layer rules), panels.test.tsx (draws every panel), services.test.ts, fakes.ts
```

Imports only go down: `shared ← core ← app ← widgets ← features ← layout ← shell` (`ui` uses only `core` and `shared`). **Features
never import each other**, and `server` never imports `src`. `test/architecture.test.ts` enforces this; fix the import, don't add an exception.

The owner asked for **SOLID** design, so extend by adding, not editing:
- **Module:** `defineModule` in a feature's `index.ts` (its component in its own file). Give it `parseConfig` and `Settings` if it has settings and `requires` if it needs the hub, SimSup, kRPC or a mod (`"krpc"`, `"mod:mechjeb"`): the layout then shows why it can't draw instead of drawing it. Never rename a saved `kind`.
- **Panel type (preset):** `definePreset` with the modules a new panel starts with, built with the helpers in `core/layout/instruments.ts` (never import the instruments feature). Never rename a saved panel `type`.
- **Computed value for modules:** a `defineSource` in the feature, read as `@<source>.<field>` by any module.
- **Feature:** a folder exporting a `FeatureModule`, plus a line in `src/features/index.ts`. It can add panels, a LINK dialog section, auto links, keyboard schemes and background work. State of its own goes in `defineService`.
- **Keyboard scheme:** a `ControlScheme` class (see `rover/DriveControl.ts`). **Game link:** a `RoutableLink`, a provider in `providers.ts`, a line in `createServices`.
- **Ops message:** its type in `shared/ops/protocol.ts` and an entry in `server/ops/handlers/`. **Fault scenario:** one `register(...)` in `server/fault/registry.ts`.
- **A reaction across services:** an event in `core/services/events.ts`, wired in `app/wiring.ts`. No module-level state; saved settings go through `core/lib/storage.ts`, never `localStorage`.

Keep logic in pure, tested modules (`shared/config/model.ts`, `shared/ops/roles.ts`, each feature's `.ts` files, `server/ops/mission.ts`, the fault engine) and keep components thin.

## Key behaviours and decisions

- **Layout**
  - Each browser has its own layout. It follows the project default (`config/default-ui.json`, bundled into the build and fetched live from `/__config/default`) until its first edit, and is then saved in localStorage as `mc.ui.v2` (the old `mc.layout.v1` migrates automatically).
  - **Only the game PC** may save the default (`PUT /__config/default` checks `isLocalAddress`). Vite doesn't watch `config/`, so saving doesn't reload everyone's page.
  - Above/below placement uses **stacks**: groups with `layout: "stack"` (unframed, one column). `editTabs` runs `normalizeStacks` after every edit, which dissolves 1-item stacks and flattens nested ones.
  - Item ids must be unique across tabs. Factory ids are the old panel titles; a second copy gets a `<tab>:` prefix.
- **Panels inside the grid:** the layout draws the frame, plate and tools (`PanelFrame`). A module renders only its contents, inside a `display: contents` wrapper, so presets look exactly like the old hand-written panels.
- **Panels are lists of modules** (design record: `docs/MODULAR_PANELS_PLAN.md`)
  - A panel draws `config.modules` when it has one; otherwise its preset builds the list from the rest of its saved config. So `default-ui.json` and old layouts need no migration, and old settings (data `fields`, camera `feed`, switchboard `kind`, note `text`, `switches`, 3D map settings) carry over.
  - The settings dialog saves `config.modules` only when the list changed; RESET MODULES TO PRESET removes it again.
  - Per-copy state (map view, camera feed) is keyed with `copyKey(ctx)`: the first module keeps the panel id, so saved state survives.
  - Each module draws behind its own `Gates` and an `ErrorBoundary` (`ui/ErrorBoundary.tsx`), which resets when the links reconnect and has a RETRY button. The shell regions and dialogs have their own boundaries, so one failure never blanks the page.
  - Settings kept per panel copy (map views, camera feeds) list their key prefix in the feature's `savedPerCopy`. On start-up, `pruneCopies` removes the ones whose panel is gone, only in a browser with its own layout. Read and write them with `useSavedPrefs`.
- **Roles are data**
  - The role table lives in `config/default-ui.json` and is owned by the hub. Edits are accepted only from the game PC (the `hello.local` flag).
  - Permissions: `command`, `lead`, `vote`, `simsup`, `hidden`, `boards[]`. Role **ids** never change; names do.
  - `command` is enforced in the browser: `send()`, `useSignal().canCommand` and keyboard arming all check `CommandGate`.
- **Switchboards and part switches** (kRPC)
  - A part is identified by its label: the name tag, or the title numbered `#1`, `#2` when titles repeat.
  - Name tags need the **KSPCommunityPartModules** or **kOS** mod, and the user has neither. Without one, kRPC throws on `Part.tag`; the reader catches that once and stops asking.
  - Kerbalism titles contain hidden rich text (`<size=1><color=#00000000>07</color></size>…`), which `cleanTitle()` strips.
- **Maps:** FIDO's 3D orbit map and RETRO's ground track map share the orbit geometry (`shared/domain/orbit.ts`), the craft choices (`core/links/craftChoice.ts`), the check list (`ui/CheckList.tsx`) and the label placer (`ui/canvasLabels.ts`). The ground track map reads terrain heights and biomes through `SurfaceDirectory` (`CelestialBody.bedrockHeight` and `biomeAt` on a 3° grid, plus a finer close-up around the landing point) and keeps each body's grids in localStorage (`mc.terrain.<body>@<radius>`, `mc.biomes.<body>@<radius>`), keyed by radius so planet packs that reuse a stock name don't share a map.
- **SOI changes on the 3D map** are predicted in the browser (`fido/trajectory.ts`), not read from KSP: drafts aren't in the game yet, and kRPC-only setups need it too. SOI radii come from each body's `mu` (`BodyInfo.mu`: `b.o.gravParameter[i]` in Telemachus, despite the `o.`) as KSP works them out. `fido/flightScene.ts` places the patches: round the craft's own body where it is now, a whole closed orbit round another body where that body will be, anything else following its body as it moves.
- **Mods other than Telemachus are optional** (CODE_STANDARDS §6). A module that can't work without kRPC or a mod declares it in `requires`. Controls whose command needs a missing mod (`mj.` → MechJeb, `modForCommand` in `core/api/mods.ts`) are disabled with the reason as a tooltip (`useMissingMod`). A keyboard scheme can refuse to arm (`ControlScheme.unavailable()`). Test it with `MOCK_MECHJEB=0 npm run mock` and with kRPC or JRTI turned off under LINK.
- **kRPC call volume:** kRPC answers on the game's own thread, so every call costs frame time. Lists many readers want (craft, bodies) go through one `SharedRequest` (`core/lib/shared.ts`). The parts reader does a full read every 4th poll and only amounts in between.
- **Mission log:** the hub sends it as its own append-only `events` message (`reset` when what a browser may see changes) and skips state messages that haven't changed. Never put the log back into the state messages.
- **Difficulty:** EASY shows per-part levels; HARD shows totals only and turns off level sorting.
- **Fault engine**
  - Runs inside the dev server and connects to kRPC itself as "Mission Control Fault Engine".
  - "Broken part" faults are re-applied every tick until SimSup clears them.
  - Shorts and leaks need an **FTE-1 Drain Valve** on the battery or tank.
  - Craft outside physics range (about 2.5 km from the active one) have **no parts** in kRPC, so faults on them wait ("not loaded") instead of failing.
- **`PushButton` is `type="button"`.** It used to submit any form it sat in. Use a real `<button type="submit">` to submit.
- **`app/useOrbit.ts`** holds hooks that read shared flight data for several features. Don't let it grow into a feature of its own.
- **Hooks:** never call a hook after `&&` or `?:` (that crashed RETRO once). With zustand, don't return `?? []` from a selector; return a stable constant (it caused an infinite render loop).
- **Remote play:** the recommended setup is Tailscale.
  - kRPC needs address `0.0.0.0` and allowed origins `localhost,http://<tailscale-ip>:5173`.
  - kRPC rejects unknown host names, so friends connect by IP.
  - Vite allows `*.ts.net` hosts.
  - A Cloudflare tunnel (`missioncontrol.majorsmakes.com` → :5173) also works. Only the web port is reachable there, so on an HTTPS page whose game host is the page's own host, all three links go through the **game gateway**: `/__game/{telemachus,krpc,jrti}`, Vite proxies to 127.0.0.1 (`src/core/links/gateway.ts`, `server/http/gameGateway.ts`). The gateway drops the Origin header, so kRPC's allowed-origins list doesn't apply to it.

## Open items (not yet checked in the real game)

Everything above was tested against the mock, not KSP. Check these in a real flight:
1. Can an FTE-1 drain valve drain **ElectricCharge** (battery shorts)?
2. Kerbalism `ProcessController` field names (`running`, `title`), used by the SURGEON switches and the process fault.
3. Decoupler crossfeed event names ("Enable Crossfeed" / "Disable Crossfeed").
4. Part-to-part transfers (`ResourceTransfer.start`).
5. Kerbalism radiation and stress aren't exposed to kRPC, so SURGEON can't show them.
6. SOI predictions on the 3D map against KSP's own patched conics (an encounter, a flyby, an escape), and that `b.o.gravParameter` reads the same for every body.
7. The ground track map: `Vessel.flight().latitude/longitude` for craft far from the active one, how long the first map of a body takes (7,200 `bedrockHeight` and 7,200 `biomeAt` calls), and whether `WaypointManager.waypoints` lists both contract and player waypoints.
8. The navball's maneuver and target markers against KSP's own, with kRPC and without (`tar.offset` and `o.nextNodeBurn` are Mission Control's own keys, answered by kRPC; `features/guido/aim.ts` works them out from Telemachus's orbits).

## Housekeeping

- `npx tsx scripts/make-default-config.ts` resets `config/default-ui.json` to the factory layout and roles.
- `docs/MISSION_OPS_PLAN.md` is the design record for roles, polls and failures (now implemented).
- `docs/GROUND_TRACK_PLAN.md` is the design record for the ground track map (now implemented).
