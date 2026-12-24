# Code review, 2026-12-24

*Second review. Covers everything since the first one ([CODE_QUALITY_REPORT.md](CODE_QUALITY_REPORT.md), commit `6fb7603`): 43 commits on `main`, about 18,600 lines added. That includes the feature-module rebuild, the 3D orbit map, modular panels, the RETRO ground track map and the camera changes. Judged against [CODE_STANDARDS.md](CODE_STANDARDS.md) and the new rule on optional mods proposed in §2. Nothing was changed; this file only records findings.*

*Update: the findings were fixed on branch `review-fixes`. See [REVIEW_FIXES_PLAN.md](REVIEW_FIXES_PLAN.md#outcome) for what was done and how it differs from what is suggested here.*

## 1. Summary

The structure has held up. Two large features (modular panels and the ground track map) landed without breaking a layer rule. Every module with settings validates them, and the test suite grew from 219 to 408 tests. The RETRO map is the best example in the codebase of "pure logic in tested files, thin components".

Most problems fall into three groups:

1. **Optional mods are handled well but by hand.** No panel breaks when kRPC, JRTI, MechJeb or Kerbalism is missing. But each panel checks for itself in its own words, there's no shared mechanism, and the safety nets (error boundaries) have gaps (§3).
2. **Costly work is repeated.** It shows up in three places: the kRPC call volume (craft and body lists fetched separately by several services), a terrain picture rebuilt 60 times while a map loads, and the ops hub resending the whole mission log on every change (§5).
3. **Copies between FIDO and RETRO.** Because features may not import each other, shared map code was copied instead of moved down a layer (§4).

| Area | Verdict |
|---|---|
| Layer rules, feature isolation | **Pass.** `test/architecture.test.ts` is green; no exceptions added. |
| Typecheck, tests | **Pass.** `tsc -b` clean; 49 files, 408 tests pass. |
| Saved-data rules (`parseConfig`, no renames) | **Pass.** Every module with `Settings` has a `parseConfig`. |
| Optional mods (new rule) | **Mostly pass.** Nothing breaks; there is no declared requirement and some gaps (§3). |
| Single responsibility, file size | **Partial.** 14 components over 150 lines; the 3D map builds its scene inside the component (§4). |
| No duplication / move code down a layer | **Partial.** Several copies between FIDO and RETRO, and client and server (§4). |
| Efficiency | **Medium concerns** in kRPC call volume, terrain loading and the hub broadcast (§5). |

## 2. Proposed rule: optional mods

To add to CODE_STANDARDS.md (not yet added):

> **Optional mods.** Telemachus is the only required mod. Everything else is optional, and the UI must work without each of them: kRPC, JRTI, MechJeb, Kerbalism, HullCameraVDS / VesselView, KSPCommunityPartModules / kOS, and DLC content.
> - A module that needs a mod **declares it** (`requires`), and the layout shows why it's missing instead of drawing the module. A missing mod never throws, blanks the page or leaves a spinner.
> - **Degrade rather than disable.** Show what can be shown without the mod (bodies without kRPC, Telemachus cameras without JRTI).
> - **Detect, then stop asking.** Detect a mod read through Telemachus from `a.mods` (`modInstalled`). Detect a kRPC-side mod by a call failing; catch it once and stop calling (as the parts reader does for `Part.tag`).
> - **Explain commands before they're pressed.** A control whose command needs a mod is disabled or labelled when the mod is missing, rather than NAKed after the press.
> - **Stop the background work.** Polling that depends on a mod stops when the mod isn't there.
> - **Test both cases.** Panel tests draw each module with the mod missing and with it present.

Finding **MOD-1** below is the mechanism this rule needs.

## 3. Optional mods: audit

### 3.1 What happens without each mod

| Mod | Used by | Without it | Verdict |
|---|---|---|---|
| kRPC | switchboards, life support, craft picker, part switches, rover driving | Each shows a notice ("NEEDS THE KRPC LINK") | OK, hand-written each time (MOD-1) |
| kRPC | 3D orbit map, target picker | Bodies come from Telemachus (`b.*`); craft lists hidden; picker offers bodies only | Good degrade |
| kRPC | ground track map | Map, track and landing point still drawn; note "NO TERRAIN: NEEDS KRPC" | Good degrade |
| kRPC | SimSup fault engine (server) | Engine shows its connection error | OK |
| kRPC (older version) | `biomeAt`, waypoints | Calls fail and are caught; the map keeps the heights and tries again only when asked | OK |
| JRTI | cameras | Telemachus cameras only; JRTI turns itself on when it answers | Good |
| MechJeb | MECHJEB panel | "MECHJEB NOT DETECTED" from `a.mods` | OK, own copy of the check (MOD-1) |
| MechJeb | `mj.*` on custom buttons and switches | Press is NAKed "MECHJEB NOT INSTALLED" | Explained only after the press (MOD-5) |
| Kerbalism | life support, process switches, process fault | "NO KERBALISM LIFE-SUPPORT RESOURCES"; no process switches; no candidates | OK |
| VesselView, RasterPropMonitor | Telemachus camera list | Cameras that need a missing mod are left out (`modInstalled`) | Good |
| KSPCommunityPartModules / kOS | part name tags | `Part.tag` failure caught once; titles used instead | Good |
| Making History (DLC) | ground track launch sites | Woomerang and Dessert are always listed | MOD-6 |
| Planet packs | ground track terrain | Grids keyed by body name **and radius** | Good |

### 3.2 Findings

**MOD-1 (medium): there is no declared kRPC or mod requirement.** `Requirement` is only `"ops" | "simsup"` ([src/app/panel.tsx](../src/app/panel.tsx)). The first review's O5 proposed `"krpc"`, but it wasn't done.
- Seven components check `useLinkState(KRPC)` themselves, each with different wording: [SwitchboardPanel.tsx](../src/features/switchboard/SwitchboardPanel.tsx), [LifeSupportPanel.tsx](../src/features/surgeon/LifeSupportPanel.tsx), [SwitchesPanel.tsx](../src/features/switches/SwitchesPanel.tsx), [DriveControlPanel.tsx](../src/features/rover/DriveControlPanel.tsx), [OrbitMapPanel.tsx](../src/features/fido/OrbitMapPanel.tsx), [GroundTrackMap.tsx](../src/features/retro/GroundTrackMap.tsx) and [TargetPicker.tsx](../src/features/fido/TargetPicker.tsx).
- [MechJebPanel.tsx](../src/features/guido/MechJebPanel.tsx) re-implements `modInstalled` from [telemachusSource.ts](../src/core/cameras/telemachusSource.ts).

**Fix:** widen `Requirement` to `"ops" | "simsup" | "krpc" | "jrti" | \`mod:${string}\``, with gates in [src/layout/gates.tsx](../src/layout/gates.tsx) that use `linkState` and `modInstalled`. Modules that degrade (the maps) keep their own check; modules that can't work at all declare it.

**MOD-2 (medium): a failed module stays failed.** `ModuleBoundary` in [ModuleStack.tsx](../src/layout/modules/ModuleStack.tsx) never resets. A module that throws while kRPC is still connecting (or during a scene change) shows "FAILED" until the user changes tab. **Fix:** reset the boundary when the session reconnects (key it on `gen` or the link states), or add a RETRY button.

**MOD-3 (medium): no error boundary outside the panels.** The top bar, tab bar, status bar and the dialogs (craft picker, LINK dialog with each feature's link section, join dialog) have no boundary ([src/shell/App.tsx](../src/shell/App.tsx), [src/main.tsx](../src/main.tsx)). An exception there, for example from an unexpected kRPC answer in the craft picker, blanks the whole UI. **Fix:** a boundary around each shell region and each dialog.

**MOD-4 (low): KEYS can arm driving without kRPC.** The top bar's KEYS button calls `keyboard.arm()`, which arms the last-used scheme, possibly DRIVE ([TopBar.tsx](../src/shell/TopBar.tsx), [KeyboardControl.ts](../src/core/services/KeyboardControl.ts)). Wheel commands then go to Telemachus, the fallback link, and fail at 10 Hz. The drive panel's own button already prevents this. **Fix:** add `available(): boolean` to `ControlScheme` and check it in `arm()`.

**MOD-5 (low): mod commands are explained only after the press.** An `mj.*` command on a general buttons, guarded or switches module gives no sign that MechJeb is missing until the NAK. **Fix:** a pure rule that maps a command prefix to the mod it needs, checked against `a.mods` to grey the control out.

**MOD-6 (low): DLC launch sites are always listed.** Woomerang and Dessert (Making History) are always offered in [sites.ts](../src/features/retro/sites.ts). Hide them when the save doesn't have them (kRPC can list launch sites).

**MOD-7 (low): tests cover only "nothing installed".** The panel tests draw every module with Telemachus alone, which is the "mod missing" case and is valuable.
- There's no fake kRPC link that is present but fails, and no `a.mods` with MechJeb on or off.
- Effects don't run in server rendering, so the background, async failure paths of mod-dependent modules aren't exercised at all.
- **Fix:** add a fake kRPC `RoutableLink` with failing directories to [test/fakes.ts](../test/fakes.ts), and a services test that starts the trackers against it.

## 4. Guideline compliance

**G-1 (medium): the 3D map builds its scene inside the component.** [OrbitMapPanel.tsx](../src/features/fido/OrbitMapPanel.tsx) spends about 120 lines of its render on orbit geometry: body placement, plan legs, closest approach, marks, extent and notes. None of it is memoized or tested. RETRO did the same job the right way, with a pure `groundScene()` and its tests ([groundScene.ts](../src/features/retro/groundScene.ts)). **Fix:** extract `orbitScene(input)` into `fido/orbitScene.ts`, with tests; the component then only gathers inputs.

**G-2 (medium): copies between features, and between client and server.** The "features don't import each other" rule was met by copying instead of moving code down a layer (standards §2).

| Copied | Where | Move to |
|---|---|---|
| `TRACK_CHOICES`, `parse…`, the ground-track settings form | `OrbitMapPanel.tsx`, `GroundTrackMap.tsx` | `src/widgets` (form) and `core/layout` (choices) |
| Body radius worked out from the orbit | `OrbitMapPanel.tsx`, `groundScene.ts`, and a third formula from periapsis in `useFlightPlan.ts` | `shared/domain/orbit.ts` |
| Status notes ("NO ORBIT SOLUTION", "ESCAPE TRAJECTORY", "ROTATION UNKNOWN") | both maps, `ui/instruments.tsx` | `shared/domain/orbit.ts` |
| KSC coordinates | `OrbitMapPanel.tsx` vs `retro/sites.ts` | `shared/domain/sites.ts` |
| Saved preferences hook (`useState` + `readJson` + `writeJson`) | `fido/OrbitMapPanel.tsx`, `retro/useGroundMapPrefs.ts`, `camera/useCameraPrefs.ts` | `useSavedPrefs(key, parse)` in `app/hooks.ts` |
| `FLYABLE` vessel types | [CraftTracker.ts](../src/core/links/krpc/CraftTracker.ts), [krpcGame.ts](../server/fault/krpcGame.ts) | `shared/krpc/` |

**G-3 (low): module-level mutable state.**
- `let route` in [core/api/cameras.ts](../src/core/api/cameras.ts) is shared by every `CameraService` and every test. It belongs in the service.
- The `let seq` id counters in [shared/config/model.ts](../shared/config/model.ts) and [switchboard/folders.ts](../src/features/switchboard/folders.ts) also make "pure" modules impure. Either pass an id maker in, or list id generation in the standards as the one allowed exception.

**G-4 (low): files over about 150 lines.** 40 non-test files are over 150 lines, 14 of them components. The biggest:
- [instruments/settings.tsx](../src/features/instruments/settings.tsx), 377 lines: split per module family.
- [ui/navball.tsx](../src/ui/navball.tsx), 374.
- [ui/components.tsx](../src/ui/components.tsx), 339: one file per primitive.
- [OrbitMapCanvas.tsx](../src/features/fido/OrbitMapCanvas.tsx), 307.
- [TabView.tsx](../src/layout/TabView.tsx), 242.

`shared/config/model.ts` (436) mixes tree edits with sanitizers; split it into `edits.ts` and `sanitize.ts`.

**G-5 (low): inline styles.** There are 137 `style={{}}`, and about 110 of them are static. The most are in DriveControlPanel (14), ApiCatalogPanel (13), ArmPanel (10) and ManeuverPanel (9). New code added more (for example the canvas styles in OrbitMapCanvas).

**G-6 (low): stale paths.** Three source comments still say the relays are in `vite.config.ts`: [cameras.ts](../src/core/api/cameras.ts), [jrtiSource.ts](../src/core/cameras/jrtiSource.ts) and [gateway.ts](../src/core/links/gateway.ts). So do [CAMERAS.md](CAMERAS.md) and [DEVELOPMENT.md](DEVELOPMENT.md). The relays are in `server/http/`.

**G-7 (low): lint comments without a linter.** Six `eslint-disable` comments exist, but ESLint isn't installed (still open from the first review). The hook-order rule has crashed RETRO before, so `eslint-plugin-react-hooks` would enforce what is now only written down.

**G-8 (low): game data cast without checking.** [ApiCatalog.ts](../src/core/services/ApiCatalog.ts) casts `a.api` straight to `ApiEntry[]` (`as unknown as`). The standards say to validate everything read back; sanitize each entry.

**G-9 (note): `useOrbit` sits in `src/app`.** It is flight-domain code shared by FIDO and RETRO. That works, but `app/` shouldn't become the place where shared feature hooks pile up. Consider an `OrbitService` in core with a thin hook.

## 5. Efficiency

Timings were measured on this PC with `tsx` against the real code; the scripts stayed outside the repo.

**E-1 (medium): the terrain picture is rebuilt for every row.** [GroundTrackCanvas.tsx](../src/features/retro/GroundTrackCanvas.tsx) rebuilds the relief image (480×240 height field, hill shade and pixels, in [mapImages.ts](../src/features/retro/mapImages.ts)) each time a terrain row arrives.
- One rebuild measured **75 ms**. A body has 60 rows, so the first load of each body stalls the page 60 times, about 4.5 s of main-thread work in total.
- The biome picture is rebuilt per row in the same way.

**Fix:** rebuild every few rows or only when complete (draw a cheap placeholder until then), or move the work off the main thread.

**E-2 (medium): kRPC call volume.** kRPC answers on KSP's game thread within a per-frame time budget, so every call adds latency to every other call (telemetry included) and can cost game frame time.
- **Craft list, fetched separately by five callers.** OrbitTracker (every 15 s), SurfaceTracker (15 s), CraftPicker (every 3 s while open), TargetPicker and CraftTracker each fetch it, at about 9 calls per craft. **Body list, fetched twice.** OrbitTracker and SurfaceTracker each fetch it, at about 15 calls per body. **Fix:** one cached craft list and body list per connection, with a time-to-live, shared by every reader.
- **Server craft list.** `KrpcGame.craftList()` ([krpcGame.ts](../server/fault/krpcGame.ts)) runs every 5 s while the fault engine is connected, and fetches **every vessel's whole part list** (`getParts().getAll()`) only to learn whether it is loaded. **Fix:** `Vessel.loaded`, one call; the browser already uses it.
- **Parts.** Reading the followed craft's parts every 1.5 s costs 3 calls per resource plus calls per module, for every part ([krpcParts.ts](../shared/parts/krpcParts.ts)). On a 200-part craft that's hundreds of calls a cycle. **Fix:** kRPC streams for resource amounts, which change constantly; keep polling for switch states, which change rarely.

**E-3 (medium): the ops hub resends everything.** On every change (each part switch, poll answer or report), [hub.ts](../server/ops/hub.ts) sends the full public state, **including up to 3,000 log events**, to every browser. SimSup browsers get the events a second time inside the SimSup state. This grows over a session. **Fix:** a snapshot when a browser joins, then append-only `event` messages and small state diffs.

**E-4 (low): scenes recomputed on every render.** OrbitMapPanel and GroundTrackMap recompute orbit paths, the ground track (0.4 ms for 5 laps) and the closest approach (2–3 ms measured) on every telemetry update. The `@target` source in [fido/sources.ts](../src/features/fido/sources.ts) runs `closestApproach` again for **each** module that reads a target field, because a source's hook runs once per reader. Each call is cheap; together it's tens of ms per second on the FIDO tab. **Fix:** memoize on the inputs, and compute shared values like the closest approach once, in a service, not per reader.

**E-5 (low): the ground map redraws on every mouse move.** GroundTrackCanvas's draw effect has no dependency list, and the pointer readout is state in the same component. Every mouse move over the map redraws all three image layers, the tracks and the labels. **Fix:** move the readout into a child component (or a ref), and give the draw effect its dependencies.

**E-6 (low): saved data keeps growing.**
- Per-copy keys (`mc.map.*`, `mc.groundmap.*`, `mc.cam.*`, `mc.sb.layout.*`) are never removed when a panel is deleted.
- Terrain and biome grids are stored as JSON, about 60 KB per body, so a full stock system takes about 1 MB of the roughly 5 MB quota. Once storage is full, writes fail silently and every visit re-reads each body from kRPC (14,400 calls per body).

**Fix:** a compact encoding (Int16 base64) or IndexedDB, and pruning when a panel is deleted.

**E-7 (low): the kRPC library loads for everyone.** It is in the main bundle (710 KB main chunk), including for players using the Telemachus-only packaged build. Load the kRPC link with a dynamic import the first time it's enabled.

**E-8 (low): idle animation loops.** [attitude.tsx](../src/ui/attitude.tsx) runs `requestAnimationFrame` and `setState` 60 times a second even when nothing moves; React bails out, but the loop never sleeps. The navball already skips unchanged frames; do the same here.

## 6. Done well

- **The modular panels design is consistent.** `defineModule`, `definePreset` and `defineSource` cover every panel; old layouts need no migration; each module has its own gate and error boundary.
- **RETRO is the model for new features:** pure, tested modules (terrain, relief, biomes, closeUp, groundScene, groundMap), services for state (TerrainMaps, SurfaceTracker, FlightTrail), thin components.
- **Link abilities are optional interfaces:** `OrbitDirectory` and `SurfaceDirectory`, with a Telemachus fallback for bodies. This is the open/closed approach from the first review, working.
- **`PolledTask`** makes sure many watchers share one poll and polls never overlap, and only the active tab is mounted, so off-screen panels cost nothing.
- **Robust against games that differ:** terrain is keyed by radius for planet packs, kRPC calls that fail are caught, and selections are re-found by name after a reload.

## 7. Suggested order

1. **The new rule and its mechanism:** add the rule to CODE_STANDARDS.md, then MOD-1 (declared requirements), MOD-2 and MOD-3 (boundaries). These are what the rule depends on.
2. **E-1, E-2, E-3:** the efficiency issues that players and the game notice.
3. **G-1 and G-2:** extract `orbitScene()` and move the shared map code down a layer, before a third map copies it again.
4. **The low items,** as each file is next touched.
