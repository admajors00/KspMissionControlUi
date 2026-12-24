# Plan: fixing the 2026-12-24 review

How the findings in [CODE_REVIEW_2026-12-24.md](CODE_REVIEW_2026-12-24.md) get fixed, on branch `review-fixes`. Each step is one or
more commits that type-check, pass the tests and build on their own. IDs refer to the review.

## Step 1: the optional-mods rule and its mechanism

1. **Rule:** add "Optional mods" to [CODE_STANDARDS.md](CODE_STANDARDS.md) (review §2).
2. **Declared requirements (MOD-1):**
   - `Requirement` becomes `"ops" | "simsup" | "krpc" | "jrti" | "mod:<name>"`.
   - `modInstalled` moves to `core/api/mods.ts`, with a pure map from a command prefix to the mod it needs (`mj.` → MechJeb).
   - `layout/gates.tsx` gets one gate per kind. Modules that can't work without a mod declare it: switchboards, life support,
     rover driving and MechJeb. Modules that degrade keep their own check: the maps and the target picker.
3. **Boundaries (MOD-2, MOD-3):** `ModuleBoundary` resets when the session reconnects and has a RETRY button. A shared
   `ErrorBoundary` in `src/ui` wraps each shell region and each dialog.
4. **Keyboard (MOD-4):** `ControlScheme.available()`; `KeyboardControl.arm()` refuses a scheme that isn't available, and
   logs why.
5. **Mod commands (MOD-5):** buttons, guarded switches and toggles whose command needs a missing mod are disabled, with the
   reason as their tooltip.
6. **Launch sites (MOD-6):** read the save's launch sites through kRPC when it can (`SurfaceDirectory.launchSites`).
   Without kRPC, list only the stock sites every game has (KSC, Island Airfield).
7. **Tests (MOD-7):** a fake kRPC link in `test/fakes.ts`, with failing directories. Panel tests draw every module with
   each requirement unmet and met, and a services test runs the trackers against failing kRPC.

## Step 2: efficiency

1. **E-1:** rebuild the relief and biome pictures every 8 rows while loading, and when complete, not for every row.
2. **E-2:**
   - One craft list and one body list per kRPC connection: cached with a short time-to-live, and one request in flight
     shared by every caller.
   - The server's craft list uses `Vessel.loaded`.
   - Parts reads: resource amounts come from kRPC streams if the mock and the library support it cleanly; otherwise keep
     polling and record why.
3. **E-3:** the ops hub sends a snapshot when a browser joins, then append-only `events` messages. A message resets the
   log when what a browser may see changes (debrief published, role changed, reset). `SimSupState.events` goes away:
   SimSup browsers get the secret events in the same stream.
4. **E-4 with G-1:**
   - `fido/orbitScene.ts`: a pure scene builder with tests; OrbitMapPanel only gathers inputs and memoizes.
   - The closest approach is worked out once per set of inputs by a service, not once per reader of `@target`.
5. **E-5:** the ground map's pointer readout moves into its own component, and the draw effect gets its dependencies.
6. **E-6:**
   - Terrain and biome grids are saved compactly (base64 of Int16 and Uint8). The old JSON form is still read.
   - Per-copy settings of panels that no longer exist are removed at start-up. Not on delete, so undo keeps them.
7. **E-7:** measure how much of the main bundle the kRPC client is. Load it lazily only if that is worth the change.
8. **E-8:** the rover attitude loop sleeps once it has settled.

## Step 3: guideline compliance

1. **G-2:** shared code moves down a layer:
   - `useSavedPrefs` into `app/hooks.ts`.
   - Body radius from an orbit, and the orbit status text, into `shared/domain/orbit.ts`.
   - Launch sites into `shared/domain/sites.ts`.
   - The track-length choice into `core/layout` and its form into `src/widgets`.
   - `FLYABLE` into `shared/krpc`.
2. **G-3:** the camera list's route moves into `CameraService`. Id counters are listed in the standards as the one
   allowed piece of module state.
3. **G-4:** split `instruments/settings.tsx`, `ui/components.tsx` and `shared/config/model.ts`. Navball, OrbitMapCanvas and
   TabView stay as they are: they are long but each does one thing, and splitting a canvas renderer buys little.
4. **G-5:** static inline styles become classes in `theme.css`.
5. **G-6:** fix the stale `vite.config.ts` mentions.
6. **G-7:** add ESLint (typescript-eslint, react-hooks) with `npm run lint`, and fix what it reports.
7. **G-8:** sanitize the `a.api` catalogue.
8. **G-9:** no change. `useOrbit` stays in `app/`; noted in CLAUDE.md as the place for hooks that read shared flight data.

## Step 4: check and document

Typecheck, tests, lint and build. Then a browser check against the mock: with kRPC on and off, with JRTI off, and with
MechJeb reported missing. Then update CLAUDE.md, the guides and the review (what was done, and anything left).
