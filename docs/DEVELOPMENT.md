# Development

## Scripts

```bash
npm run dev        # Vite dev server on :5173 (also hosts the ops hub and config endpoints)
npm run mock       # fake KSP: Telemachus :8085, kRPC :50001, JRTI :8080
npm test           # Vitest
npm run typecheck  # tsc -b
npm run lint       # oxlint
npm run build      # static files into dist/, relative paths
npm run package    # GameData zip that Telemachus itself serves (see below)
```

`#/kit` opens a living style sheet of every console part.

## Packaging for players (no Node.js needed)

```bash
npm run package
```

This builds the UI and writes `release/TelemachusMissionControl-<version>.zip` (plus an unzipped copy). The zip is a KSP `GameData` bundle:

```
GameData/Telemachus/Plugins/PluginData/Telemachus/mission-control/   the web UI
GameData/TelemachusHullcamFix/                                       optional Hullcam VDS patch
INSTALL.txt
```

Players copy `GameData` into their KSP folder, start a flight, and open **http://localhost:8085/telemachus/mission-control/index.html** (or the KSP computer's address from another device). Telemachus's own web server serves the page, so there's nothing to install or run, and because the page comes from Telemachus's origin the camera list works without `ALLOWED_ORIGINS`. Notes:

- Open it with `index.html` at the end: Telemachus doesn't serve a folder's index page, and it treats `?…` as part of the file name (the app's `#/station` links are fine).
- The page defaults to connecting back to the address it came from.
- A Telemachus update can replace its `Plugins` folder; copy `mission-control` back afterwards.
- `npm run mock` serves the packaged build the same way at http://localhost:8085/telemachus/mission-control/index.html after `npm run build`.

## How it talks to Telemachus

- **Everything goes over the WebSocket** `ws://host:port/datalink`. Telemachus doesn't check the origin of WebSocket connections, so this standalone app needs no plugin config changes. Subscriptions are sent as `{"+":[…], "-":[…], "rate":ms}`, and commands as `{"run":["f.stage"]}`.
- **Command results:** a command resolves with the value from the next push that carries it. `f.*` and `mj.*` actions reply with a `p.paused`-style code (0 = OK). The CAPCOM log shows each command as ACK or NAK with the reason.
- **Toggles send an explicit state.** For example, `f.sas[true]` is computed from live `v.sasValue`, so network lag can't cause a double toggle.
- **`p.paused` codes** (1 paused, 2 no power, 3 antenna off, 4 no antenna, 5 not in flight) light annunciators and inhibit flight controls. Time warp and pause stay available.
- **Guarded commands:** STAGE, ABORT, QUICKSAVE, QUICKLOAD and REVERT sit behind a two-step cover-and-switch. ABORT, QUICKLOAD and REVERT also need a second flip within 2 s. On the raw command line, these commands need a second **CONFIRM** press.
- **Cameras:** `/telemachus/cameras/<name>` snapshots load through an `<img>` tag, double-buffered so a refresh or a source switch never flashes black. Each monitor has a source switcher (a drop-down of every camera, with ◀ ▶ either side) and a frame-rate selector (0.5–4 FPS); its choice is remembered. The camera list is re-read every 10 s, so hull cams that come online show up. The list endpoint sends no CORS headers unless `ALLOWED_ORIGINS` includes this page, so when the browser can't read it directly, the app asks the Vite dev/preview server for it instead (`/__telemachus/cameras?hp=host:port`, see `server/http/cameraRelay.ts`); this needs no Telemachus config change. If you host `dist/` on another web server, that relay isn't there: set `ALLOWED_ORIGINS`, or add cameras by name with **+ CAM**.
- **Strip charts** plot against arrival time, not game UT, so pause, time warp and revert/quickload can't scramble them. A trace starts at the left edge and fills to the right; once the 120 s window is full it scrolls smoothly, newest sample at the right edge. A loss of signal over 3 s leaves a gap in the trace, and a backwards UT jump (revert/quickload) starts a fresh trace.

## Architecture

The app is split along the SOLID principles, so a new data source or a new mapping is an addition, not an edit:

```
UI (consoles, panels, navball, craft picker)
   │  only knows TelemetrySource + CommandSink  (src/core/links/types.ts)
   ▼
GameSession (src/core/services) ─▶ LinkRouter            (src/core/links/LinkRouter.ts)
                                     │ policy: routing.ts (pure functions, unit-tested)
                       ┌─────────────┴─────────────┐
                 TelemachusLink                 KrpcLink (facade)
            (wraps TelemachusClient)   ├ KrpcConnection   session lifecycle + backoff
                                       ├ CraftTracker     craft list, selection, active craft
                                       ├ KrpcTelemetry    keys → kRPC streams (TelemetryRegistry)
                                       └ KrpcCommands     commands → kRPC calls (CommandRegistry)
src/app/services.ts — composition root: builds the services; links/providers.ts makes the links
```

- **Single responsibility:** each class above does one job: connecting, tracking craft, streaming, commanding, routing.
- **Open/closed:** Telemachus keys map to kRPC in `telemetryMap.ts` and `commandMap.ts` registries. Supporting another key is one `register(...)` line; no class changes.
- **Liskov:** `LinkRouter`, `TelemachusLink` and `KrpcLink` are all `TelemetrySource`/`CommandSink`. Consoles can't tell which one they talk to.
- **Interface segregation:** small interfaces (`TelemetrySource`, `CommandSink`, `LinkStatus`, `CraftDirectory`); the craft picker only gets a `CraftDirectory`.
- **Dependency inversion:** high-level code depends on those interfaces. `KrpcLink` takes its session opener and selection store as parameters, so tests drive it with the mock server or fakes.

Mission operations add a server side, in the same style:

```
browser: switchboards ── PartsDirectory (shared/parts/types.ts) ── KrpcPartsReader (shared/parts/krpcParts.ts)
         MISSION / SIMSUP / poll banner ── OpsClient ──WebSocket /__ops──┐
dev server: OpsHub (server/ops/hub.ts) ── handlers/ (one per message) ── Mission (pure state: roster, polls, rules, log)
            └ FaultEngine (server/fault/engine.ts) ── Scenario registry (one file per system)
                  └ GameActions port ── KrpcGame (own kRPC session, reuses KrpcPartsReader) | fakes in tests
```

Routing rules: kRPC answers every key and command it maps, for the followed craft. Telemachus answers the rest, but only while this browser follows the active craft, because it can't see any other. Game-wide keys (`t.*`, `a.*`, `b.*`, `m.*`) always go to Telemachus.

## Mock server

`mock/server.ts` speaks the same protocol: `+`, `-`, `rate` and `run`, plus `unknown` for unrecognized keys. It flies a three-stage 2D ascent around Kerbin. It also serves three SVG "cameras" (`TelemachusFlightCamera` and two Hullcam-style `RPMCamera-ExtCam1`/`RPMCamera-ExtCam2`) for testing the switcher, and a mock `a.api` list. Like Telemachus, it also lists a `vesselview` camera that answers 503 because VesselView isn't installed, and the UI hides it. Start the mock with `MOCK_VESSELVIEW=1` to play a game that has VesselView: `a.mods.vesselview` is then true and the camera draws. Start it with `MOCK_MECHJEB=0` to play a game without MechJeb: MechJeb panels and `mj.` buttons should then explain that it's missing. Start it with `MOCK_ORBIT=100` to begin coasting on a circular 100 km orbit instead of on the pad, to try the maps and maneuver planning without flying there.

To emulate signal states, type `0`–`5` and Enter in its terminal, or call `GET /mock/paused/<code>`. To skip the ascent, `GET /mock/orbit` puts the rocket in a 100 km circular orbit (`/mock/orbit/<metres>` for another height); `/mock/orbit?rendezvous` puts it a few hundred metres from meeting Relay Sat 1 where their orbits cross.

It also runs a **mock kRPC server** on `ws://localhost:50001` (`mock/krpc.ts`, protobuf over WebSockets, protocol 2), sharing the same simulation. Craft 1–3 have **parts** (batteries, tanks, panels, wheels, antennas, drain valves, a fuel cell, a crewed cabin with a Kerbalism-style scrubber) with a simple power and resource simulation (`mock/parts.ts`), so switchboards and faults can be tried without KSP. It has four craft: the simulated rocket (active), a second rocket **Kerbal X-2** on a pad 300 m away, **Relay Sat 1** in a 100 km orbit tilted 51.6° (on rails unless you raise its physics range or make it active), and **Rover R-1**, a drivable rover on rolling hills 190 m from the pad. Open two browser windows, enable kRPC in each, and follow a different craft in each. `src/core/links/krpc/krpc.integration.test.ts` runs the real kRPC client against it.

A **mock JRTI** runs on `http://localhost:8080` (`mock/jrti.ts`). It has two cameras, the rover's NavCam and a pad camera looking east. Each renders a live view from its craft's real position and attitude, with the other craft drawn at their true bearings. Enable it with LINK → JRTI.

## Source layout

```
shared/         used by the browser and the server: ops protocol and roles, parts model, kRPC session, bodies, resources, layout model
src/core/       no React: API keys and protocol, game links (links/krpc, links/telemachus), camera sources, layout store, services
src/app/        composition root (services.ts), wiring between services, hooks, definePreset, defineModule, defineSource and the FeatureModule contract
src/ui/         plain components: seven-segment, lamps, guarded switch, throttle, charts, navball, orbit plot, theme.css
src/widgets/    components that read telemetry themselves (strip chart, system toggles, event log)
src/features/   one folder per feature (instruments, booster, guido, rover, switchboard, simsup…): its modules, presets and sources
src/layout/     panel, module and source registries, the tab grid, module stack and the layout editor
src/shell/      top bar, tab bar, status bar and the LINK, craft and join dialogs
config/         default-ui.json: the project default layout and roles (written by SAVE AS DEFAULT and role edits)
server/ops/     ops hub (WebSocket /__ops in the dev server), its message handlers and pure mission state
server/http/    relays, config endpoints and game gateway for the dev server
server/config/  reading/writing config/default-ui.json, game-PC detection
server/fault/   fault engine, scenario registry and scenarios, kRPC GameActions adapter
mock/           Node mock of the Telemachus datalink, plus mock kRPC (krpc.ts, krpcWorld.ts) and JRTI (jrti.ts) servers
test/           layer rules, a render test of every preset and module, and tests of the services together
```

Every panel is a list of **modules** (`src/core/layout/modules.ts`), and a panel type is a **preset**: the modules a new panel of
that type starts with. In a feature's `index.ts`:
- a **module** is `defineModule({ kind, title, category, description, Render, parseConfig?, Settings?, requires? })`. Never rename a
  saved `kind`. Widgets with no settings just pass their component as `Render`.
- a **preset** is `definePreset({ type, title, category, span, modules })`. Describe instrument modules with the builders in
  `src/core/layout/instruments.ts` (`readouts`, `list`, `chart`, `gauges`, `lamps`, `toggles`, `buttons`, `text`, `widget(kind)`…),
  so features don't import the instruments feature. `modules(saved)` gets the panel's saved config when it has no module list of
  its own, which is how settings from before modules (a camera's feed, a board's kind) carry over. Never rename a saved `type`.
- a **source** is `defineSource({ id, fields, useValues })`: values the feature works out, which any module reads as
  `@<id>.<field>` (`src/features/fido/sources.ts` has the target's closest approach).

A new feature is a folder plus one line in `src/features/index.ts`. The design record is
[MODULAR_PANELS_PLAN.md](MODULAR_PANELS_PLAN.md).

Fonts: DSEG7/DSEG14 (SIL OFL), VT323, Share Tech Mono and Stardos Stencil (all via npm, all self-hosted in the build).


