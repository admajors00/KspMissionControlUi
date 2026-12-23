# Modular panels: design record

*Planned 2026-12-22 on branch `Ui-editor-updates`.*

> **Status: implemented** (stages 1–7). Done slightly differently from the plan:
> - The caution panel's SIG line is a small `signal-line` widget in the flight feature (it colours the code amber), not a text module.
> - A `signed1` format (+1.2) was added for the target's relative velocity axes, and `utseg` for the digits-only universal time.
> - `copyKey(ctx)` (app/module.tsx) keeps a module's per-copy state (map view, camera feed) under the panel's id for the first module.
> - Dropping a new panel opens its settings when it is empty or is one module with settings.

## Why

The layout editor is inconsistent. A data panel (ATMOSPHERE on EECOM) has **EDIT FIELDS…** in its settings, but most
panels (TARGET on FIDO, THERMAL, ORBITAL ELEMENTS…) are fixed React components, so their labels and data can't be changed.

The goal: **every panel is a list of modules** that can be added, removed, reordered and configured (labels, data links,
commands). Modules include readouts, list screens, charts, gauges, dials, lamps, switches, buttons, sliders, maps,
cameras and the larger feature widgets. Today's panels become **presets**: they look exactly as before, and the user
can add an **empty panel** and build their own.

## Concepts

| Term | What it is | Where |
|---|---|---|
| **Module** | One block inside a panel: `{ id, kind, title?, config? }`. Modules sit one above the other in the panel body. | model: `src/core/layout/modules.ts` |
| **Module type** | What a `kind` is: title, category, description, `parseConfig`, `Render`, optional `Settings`, `requires`. Declared with `defineModule`. | `src/app/module.tsx` |
| **Preset** | A panel type: title, category, span, hazard, and the modules a new panel of that type starts with. Declared with `definePreset`. | `src/app/panel.tsx` |
| **Data link** | Where a module reads a value: a Telemachus key (`v.altitude`) or a **source field** (`@target.range`). | |
| **Source** | Values a feature works out itself (target closest approach, link state, orbit from kRPC), declared with `defineSource` and read as `@<source>.<field>`. | `src/app/sources.tsx` |

### Saved data and compatibility

- `PanelItem.type` stays as it is: it now names the preset. **No saved type is renamed** and nothing in
  `config/default-ui.json` has to change.
- A panel whose `config.modules` is an array is drawn from that list. Otherwise the preset builds the list from the
  saved config, so older settings are carried over: data panel `fields`, camera `feed`, switchboard `kind`, note
  `text`, command `switches`, 3D map settings.
- The settings dialog writes `config.modules` only when the module list was changed, so untouched panels keep following
  their preset.
- Module `kind`s are saved names too: never rename one.

## Module catalog

**Instruments** (new feature `src/features/instruments`, replacing `features/data` and `features/note`). Each one is
configured with a list of items; every item has a data link and a label.

| Kind | Draws | Item settings |
|---|---|---|
| `readouts` | seven-segment readouts in a row | key, label, format, unit, size (small/normal/big), tone, red below/above (number or key), alarm key |
| `list` | rows on one CRT screen | key, label, format, unit, hide when empty |
| `chart` | strip charts side by side | key, label, format, trace colour, height |
| `gauges` | bar gauges, in a column or a grid | key, label, full scale (number or key), unit, hide when missing |
| `dial` | analog dials (new `Dial` instrument) | key, label, min, max, format, unit, red zone |
| `lamps` | annunciator lamps | label, colour, blink, conditions; an alarm condition that turns it red |
| `master-alarm` | the MASTER ALARM button | any-of conditions |
| `toggles` | system toggles (state lamp + command) | label, command, state key, tone; columns |
| `buttons` | push buttons | label, command, face, lit key, label/command when lit, enabled-when |
| `guarded` | guarded switches | label, command, second-flip window |
| `rotary` | rotary selector | state key, command template `{v}`, options |
| `slider` | fader that sends a command | state key, command template, min/max/step |
| `text` | note, hint, alert or centred screen text, with `{key:format}` templates and show-when conditions | |

A **unit** or **text** may contain templates such as `/ {v.crewCapacity:num0}`, so a value can sit in another's unit.
**Conditions** are `{ key, op, value | ref }` with `op` one of `true false notFalse > < = !=`.

**Widgets**: each feature's interactive parts become modules of that feature, keeping their own settings:
target picker, stage ΔV table, throttle lever, navball, rover attitude, MechJeb, manual control, drive control, track,
orbit plot, 3D orbit map, maneuver planner, maneuver nodes, life support, switchboard, command switches, camera, command
log, API catalog, mods, downlink rate, signal line, the five mission-ops panels and the four SimSup panels.
`requires` (ops hub, SimSup) moves from panels to modules, so each module is gated on its own.

**Sources**: `link` (instruments: link ok, signal, stale, host…), `orbit` (fido: elements from kRPC or Telemachus, the
body's atmosphere height), `target` (fido: relative velocity axes, closest approach, relative inclination). Strip
charts read history, so they take Telemachus keys only.

## Presets: how each panel splits up

| Preset | Modules |
|---|---|
| data, chart | from saved `fields` (consecutive fields of the same view share a module, as they shared a row before) |
| custom (new) | none: **EMPTY PANEL** |
| thermal | readouts, gauges, list, chart |
| electrical-crew | gauges, readouts, chart |
| orbital-elements | readouts, list, text (alert) on `@orbit` |
| target | target picker, list on `@target`, buttons |
| propulsion-status | readouts ×2, chart |
| consumables | gauges (grid, hide missing) |
| staging | guarded, stage table |
| throttle | throttle lever, text (hint) |
| caution | master alarm, lamps, signal line |
| stage-abort, critical-commands | guarded (+ text hint) |
| vehicle-systems | toggles, toggles titled ACTION GROUPS |
| navball | navball, readouts |
| sas | toggles, rotary, text |
| mission-clocks | readouts ×2 |
| time-warp | rotary, buttons |
| data-link | list on `@link`, downlink rate |
| commnet | lamps, list |
| note | text |
| everything else | its widget |

## Editor

- **Panel settings** (⚙): title, size and hazard as now, then a **MODULES** list: each row has ▲ ▼, its kind, a title
  field, ⚙ to open its settings inline, and ✕. **+ ADD MODULE** picks any module type by category. **RESET TO PRESET**
  goes back to the preset's modules. A panel with one module opens that module's settings straight away.
- The old full-screen field editor becomes the item table shared by the instrument modules (`ItemTable`): columns per
  module kind, ⚙ for the rest, ▲ ▼ ✕, and a key picker that lists the curated keys, the live `a.api` catalog and every
  source field.
- **Palette**: presets as now, plus **EMPTY PANEL** under LAYOUT.

## Code layout and rules

- `src/core/layout/modules.ts`: pure model: `ModuleSpec`, `sanitizeModules`, `modulesFromFields`, list edits. Unit tested.
- `src/core/layout/instruments.ts`: the instrument modules' config types and builders (`readouts(...)`, `list(...)`…)
  so presets in any feature can describe instrument modules without importing the instruments feature.
- `src/features/instruments/*.ts`: pure logic (formats, templates, conditions), tested; components stay thin.
- `src/layout/modules/`: `ModuleStack` (draws a panel's modules) and the module list editor. The layout already reads
  the feature list, so it builds the module and source registries.
- `FeatureModule` gains `modules` and `sources`; `panels` holds presets. Adding a module is one `defineModule` in a
  feature and a line in its `index.ts`.
- No new inline styles: new looks go in `theme.css`.
- Tests: model and logic unit tests; `test/panels.test.tsx` draws every preset, every module type alone and with odd
  configs, and every tab, as before.

## Stages (one commit each)

1. This plan.
2. Module engine: model, `defineModule` / `definePreset`, sources, registries, `ModuleStack`, module list editor in the
   settings dialog. Existing panels keep drawing through a temporary adapter.
3. Instruments feature: the instrument modules and the item table, the `link` source; data / chart / note / custom
   presets; empty panel in the palette.
4. Convert the flight, capcom, booster, guido and retro panels.
5. Convert fido (with `orbit` and `target` sources), eecom, inco, surgeon, rover.
6. Convert camera, switchboard, switches, mission-ops and simsup; remove `definePanel` and the adapter.
7. Docs: USER_GUIDE, DEVELOPMENT, CLAUDE.md.

Each stage ends with `npm test` and `npm run typecheck` passing; UI stages are checked in the browser against `npm run mock`.
