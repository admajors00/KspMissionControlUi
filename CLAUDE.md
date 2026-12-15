# TelemachusUI — notes for Claude

A NASA-style **Mission Control** web UI for Kerbal Space Program (React 19 + Vite + TypeScript + zustand). It's a fun
project for playing KSP with friends, each person on their own console (FLIGHT, CAPCOM, EECOM…). The owner plays on
**Windows**; KSP is installed at
`C:\Program Files (x86)\Steam\steamapps\common\Kerbal Space Program\GameData`.

The README is the user-facing guide (setup, stations, layout editing, mission ops, remote play). This file is the
working context: how things fit, conventions, and what's still open.

## Run, test, build

```
npm run dev        # Vite dev server on :5173, listens on all interfaces. Also hosts the ops hub (/__ops) and config endpoints (/__config/*)
npm run mock       # fake KSP: Telemachus :8085, kRPC :50001, JRTI :8080 (use instead of the game)
npm test           # vitest (unit + integration; the hub/kRPC integration tests start real local servers)
npm run typecheck  # tsc -b
npm run build      # typecheck + vite build
npm run package    # build + scripts/package.mjs: a static build that Telemachus itself can serve (no Node for players)
```

- **Server-side code does not hot-reload.** `server/**` and the Vite plugins load once, so after changing them restart `npm run dev`.
- Before handing work back, run `npm test` and `npm run typecheck`. For UI changes, also check them in the browser against `npm run mock`.
- The user commits manually. Make each topic its own commit, and **commit only when asked**.

## How it talks to the game

Three independent links, all from the **browser** to the game PC:

| Link | Mod | Port | Used for |
|---|---|---|---|
| Telemachus WebSocket `/datalink` | Telemachus Reborn | 8085 | telemetry keys (`v.altitude`…) and commands (`f.stage`, `f.sas[true]`…) |
| kRPC WebSockets (protobuf) | kRPC 0.8 (`@krpc-org/krpc`) | 50001 | any craft (not only the active one), rover driving, **per-part** control, the fault engine |
| JRTI MJPEG | JustReadTheInstructions | 8080 | live Hullcam video |

- `src/links/`: `LinkRouter` routes each telemetry key and command to whichever link can serve it (kRPC maps in `src/links/krpc/*Map.ts`). `hub.ts` is the composition root.
- kRPC and JRTI default to the same host as Telemachus. Opened from another PC, the defaults point at the PC that served the page (`defaultHostPort()` in `src/state/store.ts`).
- Camera list and JRTI go through relays in `vite.config.ts` (CORS). `ksp/GameData/TelemachusHullcamFix` holds ModuleManager patches for Telemachus + HullCameraVDS (camera list, backwards feeds).

## Architecture map

```
src/config/     layout model (tabs → items: panel | spacer | group), pure edit functions, factory layout (builtin.ts), v1 migration
src/panels/     registry.tsx: EVERY panel type (title, category, default width, render, optional Settings). Command switches, notes
src/consoles/   the bodies of the built-in panels (one small component per panel), grouped by original station
src/ui/         grid.tsx (renders a tab; drag/drop/resize), editor.tsx (edit bar + dialogs), switchboard.tsx, navball, camera, components
src/state/      zustand stores: store.ts (links, telemetry, command log), ui.ts (this browser's layout + undo), ops.ts (ops hub client),
                parts.ts (kRPC parts polling), permission.ts (role command gate), manual.ts / drive.ts (keyboard flying / driving)
src/ops/        shared with the server: protocol.ts (messages), roles.ts (role table + permission rules)
src/parts/      parts model + PartCommand, kRPC parts reader, switchboard folders
server/ops/     OpsHub (WebSocket /__ops in the dev server) + Mission (pure state: roster, polls, rules, events)
server/fault/   fault engine: Scenario registry, scenarios/*, GameActions port, KrpcGame adapter (its own kRPC connection)
server/config/  read/write config/default-ui.json, isLocalAddress() (game-PC detection)
config/         default-ui.json: the project default layout (tabs) and roles. Written by the UI from the game PC
mock/           mock Telemachus, kRPC (krpc.ts + krpcWorld.ts with craft and a parts simulation in parts.ts) and JRTI
```

The owner asked for **SOLID** design, so follow the existing seams:
- Add a panel with one entry in `src/panels/registry.tsx`.
- Add a fault scenario with one `register(...)` in `server/fault/registry.ts`.
- New game backends implement interfaces (`PartsDirectory`, `GameActions`, link interfaces) rather than branching.

Keep logic in pure, tested modules (`config/model.ts`, `ops/roles.ts`, `panels/switchTargets.ts`, `server/ops/mission.ts`, the fault engine) and keep components thin.

## Key behaviours and decisions

- **Layout**
  - Each browser has its own layout. It follows the project default (`config/default-ui.json`, bundled into the build and fetched live from `/__config/default`) until its first edit, and is then saved in localStorage as `mc.ui.v2` (the old `mc.layout.v1` migrates automatically).
  - **Only the game PC** may save the default (`PUT /__config/default` checks `isLocalAddress`). Vite doesn't watch `config/`, so saving doesn't reload everyone's page.
  - Above/below placement uses **stacks**: groups with `layout: "stack"` (unframed, one column). `editTabs` runs `normalizeStacks` after every edit, which dissolves 1-item stacks and flattens nested ones.
  - Item ids must be unique across tabs. Factory ids are the old panel titles; a second copy gets a `<tab>:` prefix.
- **Panels inside the grid:** the grid draws the frame, plate and tools. `Panel` inside `ItemChrome` renders only its children.
- **Roles are data**
  - The role table lives in `config/default-ui.json` and is owned by the hub. Edits are accepted only from the game PC (the `hello.local` flag).
  - Permissions: `command`, `lead`, `vote`, `simsup`, `hidden`, `boards[]`. Role **ids** never change; names do.
  - `command` is enforced in the browser: `send()`, `useSignal().canCommand` and keyboard arming all check `state/permission.ts`.
- **Switchboards and part switches** (kRPC)
  - A part is identified by its label: the name tag, or the title numbered `#1`, `#2` when titles repeat.
  - Name tags need the **KSPCommunityPartModules** or **kOS** mod, and the user has neither. Without one, kRPC throws on `Part.tag`; the reader catches that once and stops asking.
  - Kerbalism titles contain hidden rich text (`<size=1><color=#00000000>07</color></size>…`), which `cleanTitle()` strips.
- **Difficulty:** EASY shows per-part levels; HARD shows totals only and turns off level sorting.
- **Fault engine**
  - Runs inside the dev server and connects to kRPC itself as "Mission Control Fault Engine".
  - "Broken part" faults are re-applied every tick until SimSup clears them.
  - Shorts and leaks need an **FTE-1 Drain Valve** on the battery or tank.
  - Craft outside physics range (about 2.5 km from the active one) have **no parts** in kRPC, so faults on them wait ("not loaded") instead of failing.
- **`PushButton` is `type="button"`.** It used to submit any form it sat in. Use a real `<button type="submit">` to submit.
- **Hooks:** never call a hook after `&&` or `?:` (that crashed RETRO once). With zustand, don't return `?? []` from a selector; return a stable constant (it caused an infinite render loop).
- **Remote play:** the recommended setup is Tailscale.
  - kRPC needs address `0.0.0.0` and allowed origins `localhost,http://<tailscale-ip>:5173`.
  - kRPC rejects unknown host names, so friends connect by IP.
  - Vite allows `*.ts.net` hosts.
  - A Cloudflare tunnel (`missioncontrol.majorsmakes.com` → :5173) also works. Only the web port is reachable there, so on an HTTPS page whose game host is the page's own host, all three links go through the **game gateway**: `/__game/{telemachus,krpc,jrti}`, Vite proxies to 127.0.0.1 (`src/links/gateway.ts`, `gameGateway()` in `vite.config.ts`). The gateway drops the Origin header, so kRPC's allowed-origins list doesn't apply to it.

## Open items (not yet checked in the real game)

Everything above was tested against the mock, not KSP. Check these in a real flight:
1. Can an FTE-1 drain valve drain **ElectricCharge** (battery shorts)?
2. Kerbalism `ProcessController` field names (`running`, `title`), used by the SURGEON switches and the process fault.
3. Decoupler crossfeed event names ("Enable Crossfeed" / "Disable Crossfeed").
4. Part-to-part transfers (`ResourceTransfer.start`).
5. Kerbalism radiation and stress aren't exposed to kRPC, so SURGEON can't show them.

## Housekeeping

- Three placeholder files were left by the layout rewrite and should be removed: `git rm src/ui/layout.tsx src/ui/gridContext.ts src/state/layout.test.ts`.
- `npx tsx scripts/make-default-config.ts` resets `config/default-ui.json` to the factory layout and roles.
- `docs/MISSION_OPS_PLAN.md` is the design record for roles, polls and failures (now implemented).
