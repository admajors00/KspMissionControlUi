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

## Outcome

All four steps are done on `review-fixes`. Typecheck, 435 tests, lint and build pass. Checked in the browser against the
mock with kRPC on and off, with JRTI off and with MechJeb missing: no module failed, every one that can't work said why,
and the console was clean. **Not checked in real KSP.**

Where the result differs from the plan:

- **No `"jrti"` requirement.** Without JRTI, the camera panels use Telemachus's own camera feed, so nothing needs to be
  hidden. `Requirement` is `"ops" | "simsup" | "krpc" | "mod:<name>"`.
- **Names:** the module boundary is the shared `ErrorBoundary` (`src/ui`), with `resetKey` and RETRY. The keyboard check
  is `ControlScheme.unavailable()`, which returns the reason instead of a boolean.
- **E-1:** the pictures are rebuilt every 6 rows (`SHOW_EVERY_ROWS`), and with the rows read so far when the link drops.
- **E-2, parts reads:** no kRPC streams. Streams would mean fewer messages, but kRPC evaluates every stream on every
  physics frame. Hundreds of them would cost the game more, and that can't be measured without KSP. Instead, a full read happens every 4th poll and the polls in between read only resource amounts and solar flow.
- **E-4:** the orbit scene is a pure, tested builder (`fido/orbitScene.ts`), but it isn’t memoized yet. Its
  inputs change on every telemetry update, so a memo would rarely hit. Worth measuring in a real game with many craft.
- **E-7:** kRPC isn't loaded lazily. It adds about 124 KB (40 KB gzipped) to the main chunk, and its compiler is already
  loaded only when needed. Loading the rest lazily would make every kRPC call asynchronous behind a wrapper, which isn't
  worth it.
- **G-5:** the classes are in `src/ui/styles.css` as `u-<property>-<value>` utilities, so `theme.css` keeps only the
  look of the screens.
- **G-7:** oxlint instead of ESLint: typescript-eslint doesn't accept TypeScript 7 yet. It checks the rules of hooks
  (error) and effect dependencies (warning).
