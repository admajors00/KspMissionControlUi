# Mission Operations Plan — Roles, Subsystems and Failure Puzzles

Status: **implemented** (phases 0–5). This was the design for multi-person missions in Mission Control; the README's "Mission operations" section is the user guide. Decisions taken on the open questions: the fault engine and shared state run in the dev/preview server; difficulty is a SimSup setting (EASY shows part levels, HARD only totals); SimSup can start faults now, at a MET, at a random time in a window, or on an event.

Still to confirm in a real KSP flight: whether the FTE-1 drain valve can drain ElectricCharge, Kerbalism's ProcessController field names (`running`, `title`), the crossfeed toggle's event names, and kRPC part-to-part transfers.

## Goal

Run a KSP mission as a team, each person at their own browser with one role, the way a real mission control room works. Today the team is:

- **BOOSTER**: staging and throttle
- **GUIDO / pilot**: pitch, yaw and roll
- **FLIGHT**: flight director, tells the others what to do

The aim is to add roles for monitoring subsystems. Stock KSP doesn't make subsystems demanding enough to be anyone's whole job, so this plan does two things:

1. Make subsystems matter, through mods and through failures.
2. Make failures into **puzzles the team has to diagnose and work around**, not a button that attempts a repair.

---

## 1. Mods that make subsystems matter

| Mod | What it adds | Notes |
|---|---|---|
| **Kerbalism** (Core + Config, 3.19, KSP 1.8–1.12) | Life support (food, water, oxygen, CO₂), crew stress, radiation and solar storms, part wear and failures, signal and data limits, a real power budget | The best match. Needs both Core and Config. Optional add-ons: engine failures, SystemHeat extras. Changes a lot of game systems, so read its mod-compatibility page before adding it to a modded install. |
| **OhScrap!** | Random failures for engines, gimbals, batteries, reaction wheels, control surfaces, parachutes. Some parts can be repaired remotely, others need an EVA. | SpaceDock flags it as possibly outdated for the newest KSP. Test on a copy of the install. Don't combine it with Kerbalism's failures. |
| **Less Real Test Flight** | Reliability like the TestFlight mod for stock and stockalike parts (KSP 1.12). Parts get more reliable with flight data. | Another failure source. Use **one** failure system. |

The fault engine in section 4 works **without any mod**. Mods add more systems to manage and more switches to use.

## 2. Roles

The app already has these stations: FLIGHT, CAPCOM, BOOSTER, GUIDO, FIDO, EECOM, RETRO, INCO.

| Role | Responsible for | What makes it a full job |
|---|---|---|
| **FLIGHT** | Runs the mission, calls Go/No-Go polls, makes final decisions | Enforcing the flight rules; choosing between fixes |
| **CAPCOM** | The only voice to the pilot/crew | Keeps communication disciplined |
| **BOOSTER** | Staging, throttle, engine health | Engine failures, running out of propellant, calling aborts during ascent |
| **GUIDO** | Attitude, SAS modes, pilot inputs | Losing a reaction wheel or gimbal, saving RCS propellant |
| **FIDO** | Trajectory, burn planning, rendezvous | Works out the burns BOOSTER and GUIDO then fly; replans after losing fuel |
| **RETRO** | Deorbit timing, landing site, emergency return options | Keeps an abort-to-home option ready at every point |
| **EECOM** | Power, heat, life support | Power budget, scrubbers, radiators, fuel cells, oxygen and water margins |
| **INCO** | Antennas, signal, data | Communication blackouts, data backlog, what to send before losing signal |
| **SURGEON** | Crew health (with Kerbalism) | Stress, radiation dose, when to shelter from solar storms |
| **PAYLOAD / SCIENCE** | Experiments, deploying payloads | When to run experiments, what data to keep or send |
| **SimSup** (simulation supervisor) | Hidden; creates failures on purpose | Makes every other role matter (see section 4) |

### Other ways to split responsibility

- **Each station only sees its own data.** Build a layout per role with only its data fields. FLIGHT only knows what people report. The layout editor already supports this.
- **Go/No-Go polls** before launch, before the orbit-raising burn, before deorbit. Each station checks its systems before answering GO.
- **Flight rules written before launch**, e.g. "below 15% battery, abort the science phase", or "two reaction wheels lost: return home".
- **Shift handovers:** a launch team hands off to an orbit team, with a status briefing between them.
- **Split by craft:** with kRPC, or with two copies of KSP and Luna Multiplayer, a lander team and an orbiter team each have their own EECOM and GUIDO.
- **One voice to the crew:** only CAPCOM talks to the pilot. Everyone else goes through FLIGHT.

---

## 3. Design rules for failure puzzles

A failure should never be fixed by pressing "repair". It should be **diagnosed and worked around** with what KSP really offers.

1. **Show symptoms, never causes.** EECOM sees charge falling faster than expected, not "BATTERY 2 FAILED".
2. **Diagnosis takes actions.** Lock bank A: did the drain stop? Turn off the heater: did usage change? A wrong test costs time or resources.
3. **Faults persist and fight back.** The fault engine keeps applying the fault's effect every tick until the team isolates it. A *dead* bank stays dead: the team works around it, not fixes it.
4. **Problems spread.** Low power shuts down the reaction wheels, then attitude drifts, then the antenna loses its link, then INCO loses data. Each role sees part of the picture and has to report it.
5. **There's more than one fix, and each costs something.** Shed load, run fuel cells (uses FIDO's fuel), point the solar panels at the sun (fights GUIDO's burn attitude), draw from the other stage's battery (uses up its reserve). FLIGHT chooses. No single role can solve it alone.

### The "wiring" a team can reroute (what KSP gives us)

- **Resource flow on a part, on or off** (the green arrow / lock in the right-click menu): works like a circuit breaker for a battery or a tank.
- **Crossfeed** on decouplers and docking ports: whether power and fuel cross between sections or to a docked craft.
- **Moving resources between specific parts** (kRPC `ResourceTransfer`).
- **Shedding load:** reaction wheels, antennas, lights, heaters, experiments, Kerbalism processes (scrubbers, fuel cells).
- **Making power:** deploy and aim solar panels (GUIDO has to orient the craft), fuel cells, engine alternators (BOOSTER has to burn).
- **Any right-click action** through kRPC part modules: read fields, set fields, trigger events and actions, including ones added by mods.

## 4. Example scenarios

| Hidden fault | What the team sees | Workable fixes |
|---|---|---|
| Short in battery bank B | Charge falls faster than the expected load, worse while transmitting | Find it by locking banks one at a time, lock B, shed load, change the timeline |
| Dead battery bank | Less storage than expected; charge swings sharply between sun and shadow | Work around it: shed load while in shadow, run fuel cells, aim panels for the sun |
| Fuel leak in tank 3 | Propellant drops while the engines are off, and the center of mass shifts | Find the tank, move fuel out of it, FIDO replans with the smaller budget |
| Reaction wheel failure | Attitude responds slowly or drifts | Steer with RCS (EECOM and BOOSTER budget monoprop), reschedule burns |
| Stuck engine gimbal | The craft yaws off course when the engine fires | GUIDO corrects with RCS or differential throttle; shorter burns |
| Solar panel jammed half-deployed | Less power from the sun than planned | Turn the craft so the panel catches more sun, which competes with INCO's antenna pointing |
| Antenna degraded | Weak signal, data backing up | Switch antenna, cut the data rate, choose what to send first |
| Radiator fault (Kerbalism/SystemHeat) | Temperatures climbing on part of the craft | Cut the heat-making loads, change attitude for shade, shut down the reactor or engine |

---

## 5. Architecture (fits the existing SOLID link layer)

Everything in-game goes through the **kRPC link** that already exists (`src/links/krpc/`). New pieces:

```
                     ┌──────────────────────────── shared dev server (vite plugin / mock) ─┐
SimSup console ─────▶│ FaultEngine  ── ticks every 1 s ──▶ effects via kRPC (server-side   │
(hidden station)     │   │                                 kRPC client, not a browser)     │
                     │   ├ ScenarioRegistry  (one file per scenario: open/closed)          │
                     │   ├ ScenarioRuntime   (state, escalation, clear conditions)         │
                     │   └ EventLog          (timeline for the debrief)                    │
                     │ SharedState: Go/No-Go polls, roles, flight rules  ◀── WebSocket ──┐ │
                     └───────────────────────────────────────────────────────────────────│─┘
Station consoles (browsers) ── telemetry/commands via LinkRouter (existing) ─────────────┘
   EECOM / BOOSTER / INCO "switchboard" panels: lock and unlock resources, crossfeed,
   resource transfers, load switches, part-module actions  →  new kRPC command registries
```

### New modules

- **`src/links/krpc/partsMap.ts`**: new registry entries (open/closed, like `telemetryMap.ts`/`commandMap.ts`) for parts, resources, crossfeed, transfers and part-module fields, events and actions. Keys get a Telemachus-like naming scheme, e.g. `parts.resource.enabled[<partTag>,ElectricCharge]`.
- **Part addressing:** use **part tags** (kRPC/kOS name tags set in the VAB) so scenarios and panels say `battery-bank-B` and not part ids. Group several parts under one tag for a "bank".
- **`server/fault/`** (new; runs in the dev server, or a small Node process next to the mock):
  - `Scenario` interface: `{ id, title, roles, arm(ctx), tick(ctx, dt), isCleared(ctx), symptoms }`. Each scenario is one file, so adding one never touches the engine.
  - `FaultEngine`: starts, stops and ticks scenarios, applies effects through an injected `GameActions` interface (dependency inversion: tests use a fake, the real one wraps kRPC).
  - `EventLog`: timestamped events (fault started, first anomaly report, every team action, fault cleared).
- **Shared state channel:** a small WebSocket hub on the dev server for state that every browser must see: Go/No-Go polls, role assignments, flight rules, mission clock, and the SimSup control channel. (Today each browser is independent; this is the first shared piece.)
- **Role-based access:** each browser picks a role at join time. Consoles and commands are filtered by role, e.g. only EECOM sees the power switchboard, and only SimSup sees the fault console. Not a security boundary; it's for keeping the game honest.

### UI

- **SimSup console** (hidden station): scenario list, arm now / at a given time / randomly in a window, live status of each fault (detected? isolated? cleared?), and a manual fault override.
- **Switchboards** for EECOM, BOOSTER and INCO: a schematic-style list of tagged banks and tanks with flow toggles, crossfeed switches, transfer controls and load switches. These are tools, not "repair" buttons.
- **Go/No-Go board**: FLIGHT starts a poll, and each station answers GO / NO-GO / STANDBY.
- **Flight rules panel**: read-only rules written before launch, visible to everyone.
- **Debrief view**: the event log as a timeline (fault start → first report → diagnosis → fix), exportable.

---

## 6. Phased plan

**Phase 0 — check kRPC can do it (half a day)**
- [x] Confirm against kRPC 0.8 docs and with a test flight what's settable vs read-only: `Resource.enabled`, resource amounts, crossfeed on decouplers and docking ports, `ResourceTransfer.start`, `Module.setField*`, `triggerEvent`, `setAction`, `Part.tag`.
- [x] Find out how to make a "short" (an ongoing drain): resource transfer to a dump part, or a Kerbalism/stock consumer forced on, or toggling flow.
- [x] Note anything that only works for the active vessel.

**Phase 1 — part control (switchboards)**
- [x] `partsMap.ts` registries + part tags; telemetry keys for each tagged bank and tank.
- [x] EECOM power switchboard, BOOSTER propellant switchboard (transfers, crossfeed), INCO antenna switches.
- [x] Unit tests with a fake session; extend the kRPC mock with parts, tags and resources.

**Phase 2 — shared state**
- [x] WebSocket hub on the dev server; role selection on join; role-filtered consoles.
- [x] Go/No-Go board and flight rules panel.

**Phase 3 — fault engine and SimSup**
- [x] `Scenario` interface, registry, runtime, `GameActions` port with a kRPC adapter and a fake.
- [x] First scenarios: battery short, dead battery bank, solar panel jam.
- [x] SimSup console; event log.

**Phase 4 — more scenarios and spreading problems**
- [x] Fuel leak, reaction wheel failure, stuck gimbal, degraded antenna.
- [x] Cascades: low power shuts down reaction wheels, then attitude drifts, then the link drops.
- [x] Debrief timeline view and export.

**Phase 5 — mod integration (optional)**
- [x] Kerbalism: life support and radiation telemetry for EECOM/SURGEON; its process switches (scrubbers, fuel cells) on the switchboard; radiator/heat faults.
- [x] Decide whether to use Kerbalism's own failures, or keep failures entirely in the fault engine (more control over the puzzle).

## 7. Open questions

- Should the fault engine run in the dev server (simplest) or as its own process, so it also works with the packaged, Telemachus-served build? (Packaged builds have no Node server today.)
- With two copies of KSP and Luna Multiplayer, does each copy need its own fault engine, or does one engine talk to both kRPC servers?
- How much should the UI hide? Should EECOM see each battery's charge (easier), or only the whole craft's (harder diagnosis)? Could be a difficulty setting.
- Scenario timing: SimSup picks, random within a window, or triggered by events (e.g. "on the first burn after orbit")?
- Do failures carry over across quicksave/quickload, or reset with the scenario?

## 8. Related notes

- kRPC limits that still apply: staging, maneuver nodes and precision mode only work on the active vessel; cameras show only the active vessel; time warp is shared.
- To have more than one craft fully simulated far apart: two copies of KSP + Luna Multiplayer, each copy with its own Telemachus port (e.g. 8085 / 8086).
