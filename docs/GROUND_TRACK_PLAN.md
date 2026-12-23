# Ground track map: design record

A flat (equirectangular) map of the body the craft is at, for the RETRO console: the terrain, the ground track behind
and ahead of the craft, where it will come down, and markers for other craft and places on the surface.

## What it shows

- **The body.** With kRPC, a relief map sampled from `CelestialBody.bedrockHeight` on a 3° grid (120 × 60 points), sea
  drawn apart from land on bodies with an ocean (`hasOcean`). It loads row by row, so it fills in as it comes, and is
  kept per body in this browser (`mc.terrain.<body>`) so it loads once. Without kRPC the map is the latitude/longitude
  grid alone.
- **The ground track.** The path ahead for 1–5 laps (the panel's setting, as on the 3D map), laps fading, split where it
  crosses the 180° meridian. Behind the craft, the trail it has actually flown (recorded while the map is open, cleared
  on a change of body).
- **The landing point.** Telemachus' `land.predictedLat/Lon` while `land.timeToImpact` gives a time; otherwise where the
  predicted track first meets the terrain (the height map, else sea level). It ignores drag, and says so.
- **Other craft and places** on the same body, chosen in a dropdown like the 3D map's CRAFT list: landed and splashed
  craft (kRPC), waypoints (kRPC: contracts' and the player's own), and the stock launch sites (a built-in table).

## Where the code goes

The 3D map (FIDO) already has the orbit geometry and the ground-track prediction. Features can't import each other, so
what both need moves down a layer first, without changing behaviour:

| What | From | To |
|---|---|---|
| Orbit elements, `groundTrack`, `wrap180`, `meanMotion`, `spinOf`… | `features/fido/orbit3d.ts` | `shared/domain/orbit.ts` (pure, next to `kepler.ts`) |
| `onGround` | `features/fido/systemMap.ts` | `shared/domain/orbit.ts` |
| `chosenCraft`, `toggleCraft`, `SavedCraft` | `features/fido/systemMap.ts` | `src/core/links/craftChoice.ts` |
| `useOrbit` | `features/fido/useOrbit.ts` | `src/app/useOrbit.ts` |
| The checkbox row of the CRAFT list | `features/fido/MapControls.tsx` | `src/ui/CheckRow.tsx` (and its styles to `theme.css`) |

New game-link ability (added, nothing existing changes):

- `SurfaceDirectory` in `core/links/types.ts`: `craftPositions(ids)` (lat/lon/altitude), `terrain(body, points)`
  (heights), `hasOcean(body)` and `waypoints()`. Offered by the kRPC link (`krpc/KrpcSurface.ts`) as
  `RoutableLink.surface`, and found by `GameSession.surface()`.
- The kRPC mock answers the same calls: a made-up terrain with continents and seas, the craft's lat/lon it already has,
  and a few waypoints.

The map itself, in `features/retro/`:

| File | Job |
|---|---|
| `terrain.ts` (+ test) | The sampling grid, height lookup (bilinear), relief colours. Pure. |
| `TerrainMaps.ts` (+ test) | Service: loads and caches one height grid per body through `SurfaceDirectory`. |
| `SurfaceTracker.ts` (+ test) | Service: polls the craft list, the chosen craft's positions and the waypoints while a map is open. |
| `groundMap.ts` (+ test) | Pure: the map's choices (`parseGroundMapPrefs`), the markers for a body, the trail, projection and splitting lines at ±180°. |
| `sites.ts` | The stock launch sites (Kerbin). |
| `GroundTrackMap.tsx` | The module: reads telemetry and the services, builds the scene. Thin. |
| `GroundTrackCanvas.tsx` | Draws a scene on a canvas. |
| `GroundMapControls.tsx` | The SURFACE dropdown (chips and check rows), like the 3D map's. |

`groundTrack` gets an optional `heightAt(lat, lon)` so the impact point follows the terrain, with a test.

Registered as a module `ground-track-map` and a preset `ground-track` (TRAJECTORY), and placed on the RETRO tab in the
factory layout (`core/layout/builtin.ts`) and the project default (`config/default-ui.json`). Per-copy choices are saved
under `mc.groundmap.<copyKey>`.

## Commits

1. This plan.
2. Move the shared orbit and craft-choice code down a layer (mechanical; no change in behaviour).
3. Add the surface link ability: kRPC and the mock.
4. Let the ground-track prediction meet terrain.
5. Add the ground track map to RETRO.
6. Docs (USER_GUIDE, CLAUDE.md).

## Not checked in KSP

Against the mock only. In a real game, check: `Vessel.flight().latitude/longitude` for craft far from the active one,
how long the 7,200 `bedrockHeight` calls take, and that waypoints list both contract and player waypoints.

## Left out

Zoom and pan, a day/night terminator, and drag in the landing prediction (Telemachus' own prediction is used when it has
one).
