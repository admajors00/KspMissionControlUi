# User guide

How to use each station and the layout editor. Setup is in the [README](../README.md).

## Stations

| Tab | Role | Highlights |
|---|---|---|
| FLIGHT | Overview | Altitude, velocity, Ap/Pe, strip charts, caution and warning panel, camera feed, STAGE and ABORT |
| CAPCOM | Command | SAS, RCS, gear, brakes, lights, AG1–10, uplink/downlink log, raw command line, critical commands (quicksave/quickload/revert) |
| BOOSTER | Propulsion | Throttle lever, ΔV and per-stage table, mass, consumables gauges |
| GUIDO | Guidance | KSP-style navball with prograde/normal/radial/maneuver/target markers, SAS mode rotary switch, MechJeb SmartASS, keyboard/fly-by-wire manual control |
| FIDO | Flight dynamics | Orbital elements, orbit plot (the **3D ORBIT MAP** is in the palette), target (pick another craft, listed with its situation, or a body; craft need kRPC), maneuver planning (draw up and edit nodes) and the maneuver node list |
| EECOM | Environment | Pressures, temperatures, thermal margins, EC, crew |
| RETRO | Time and landing | MET/UT clocks, time-warp rotary switch, pause, impact prediction, the **ground track map** |
| INCO | Comms and API | Link state, downlink rate, CommNet, `a.mods`, live `a.api` catalog with a click-to-watch list, comms switchboard |
| ROVER | Surface drive | Wheel throttle/steering through kRPC, car-style attitude indicator, drive camera, cruise control, track |
| SURGEON | Life support | Kerbalism supplies and wastes with time remaining, life-support switchboard |
| MISSION | Control room | Crew roster, Go/No-Go polls, flight rules, anomaly reports, mission clock, mission log and debrief |
| SIMSUP | Faults (hidden) | Only on the SIMSUP console: arms failures, watches the team's response, publishes the debrief |

EECOM, BOOSTER and INCO also have **switchboards** (see [Mission operations](MISSION_OPS.md)).

Keyboard shortcuts:

- `Alt+1…9` switches stations.
- With a camera monitor focused: `←`/`→` cycle sources, `1`–`9` pick one.
- With the throttle lever focused: `↑`/`↓` (hold Shift for fine steps), `Z` for full, `X` for cut.
- **Keyboard flight control** (arm with **KEYS** in the top bar or in GUIDO; works on every station). Keys match KSP's defaults:

  | Keys | Action |
  |---|---|
  | `W` / `S` | pitch down / up |
  | `A` / `D` | yaw left / right |
  | `Q` / `E` | roll left / right |
  | `I` / `K` | translate down / up |
  | `J` / `L` | translate left / right |
  | `H` / `N` | translate forward / back |
  | `Caps Lock` | fine control (25 % rotation), like KSP |
  | `Esc` | safe the keyboard |

  Inputs go out as `v.setPitchYawRollXYZ` about 10 times a second. Fly-by-wire (`v.setFbW`) engages only while a key or GUIDO slider is active, then hands control back to the pilot in KSP. Rotation eases in like KSP's key input; translation is on/off per axis (Telemachus applies only the sign) and needs RCS on. Keys are ignored while you type in a field or hold Ctrl/Alt; the keyboard safes itself if the uplink drops.

`#/kit` opens a living style sheet of every console part.


## Navball

GUIDO's attitude indicator works like KSP's navball: a gimbal ball that turns in heading, pitch and roll, with the fixed yellow vessel chevron, a heading readout and a speed readout.

![Navball with prograde, normal and radial markers](navball-markers.png)

- **Markers:** prograde / retrograde (yellow-green), normal / anti-normal (magenta) and radial out / in (cyan), worked out from Telemachus's orbit vectors `o.pos` and `o.vel`. Normal and radial come from the orbit, as in KSP.
- **Maneuver and target:** the next node's burn (blue) and the target / anti-target (pink) appear while there is a node or a target. With kRPC they are measured in the game, so the burn marker follows what's left of the burn and a targeted docking port is marked itself. Without kRPC they are worked out from the orbits Telemachus reports: the burn marker then shows the burn as planned, and a target only shows while it orbits the same body as the craft (or is that body). KSP's target belongs to its active craft, so neither target marker shows while you follow another one.
- **Speed mode:** **AUTO** uses surface mode on the ground and low in the atmosphere (below half the atmosphere height) and orbit mode above, like KSP. **SURFACE** / **ORBIT** force one. In surface mode prograde follows velocity relative to the ground (the body's rotation is removed using its sidereal period from `shared/domain/bodies.ts`).
- **Roll convention:** Telemachus's `n.roll` is Unity's `eulerAngles.z`, positive = left wing down. A VAB rocket on the pad reports about -90°, so the ball shows east on the right, as KSP does.
- **Control gauges:** while keyboard control is armed, the pointers around the ball show the pitch / yaw / roll being sent.

## Maneuver planning

**MANEUVER PLANNING** draws up a node, then uplinks it. The uplinked nodes are listed in their own panel, **MANEUVER NODES**, with when each burns, its Δv and the Ap / Pe it leads to. **EDIT** there loads a node into MANEUVER PLANNING to change it (**UPDATE NODE #n**), and **DEL** deletes it.

- **Execute at:** apoapsis, periapsis, T + seconds, or (with a target round the same body) the **ascending / descending node** relative to the target's orbit. The time is worked out when you choose it; **− / +** then move it earlier or later, by the **TIME STEP** slider (1 s to 1 h). **− ORBIT / + ORBIT** move it a whole orbit (of the orbit the burn is on, after any earlier nodes), so it stays at the same point, say apoapsis, one lap earlier or later. The line below says which orbit from now it's on.
- **Δv:** prograde, normal and radial, typed or nudged with **− / +** by the **Δv STEP** slider (0 to 1000 m/s; at 0 the buttons rest). **ZERO** clears them.
- **Step sliders** grow exponentially: each equal move multiplies the step by the same amount (tenfold every fifth of the Δv slider), so fine steps and large ones are both easy to reach. The Δv one is shifted to start at exactly 0. The scale under each slider marks its tenfold steps.
- **Result:** the Ap and Pe after the burn (and after any earlier nodes), and with a target the relative inclination before → after. They're worked out in the browser from the current orbit, as if the burn were instant.

The node being drawn up is kept while you switch tabs.

**WARP TO NODE** on **TIME WARP CONTROL** warps to the next node: it stops 30 s before the burn starts, which is the node's time less half the burn (worked out from KSP's stage figures for thrust, Isp and mass). It goes as fast as KSP allows, slowing a rate at a time so it never has less than about 10 real seconds at the current rate, and the last stretch is left at 1×. The line beside it says how long it has to go. Press it again, **WARP STOP**, the dial or the game's own warp keys to stop; it gives up whenever someone else changes the warp. It works with Telemachus alone.

## Target

**TARGET** picks another craft (needs kRPC) or a body, and shows its range and relative velocity. When the target goes round the same body as the craft, the relative velocity is also split into **X RADIAL**, **Y NORMAL** and **Z PROGRADE**: the craft's velocity relative to the target, along the same axes as a maneuver node, so a node with the opposite numbers burned now would cancel it. When both are in orbit it adds the **closest approach**, the **time to it** and the **relative inclination** of the two orbits. The approach follows the planned nodes, as on the 3D map. These are worked out in the browser from both orbits.

## 3D orbit map

Add **3D ORBIT MAP** from the palette (**LAYOUT → + PANEL → TRAJECTORY**). It draws orbits, tilted as they really are, round a wireframe globe. Drag to turn it, scroll or **+ / −** to zoom. The view is sized to the current craft's own orbit, so drawing up a burn or ticking craft in the list never zooms it; **FIT ALL** takes in every orbit shown, planned ones included. **RESET VIEW** goes back to the craft.

- **Current craft:** green, dashed where the orbit passes behind or under the surface, with Ap, Pe and the ascending / descending nodes (AN, DN). Escape trajectories are drawn as an open curve. On the ground only its position is shown.
- **Other craft:** **CRAFT ▾** opens a list of every craft in flight over the map; tick the ones to show (needs kRPC). A click outside it or Escape closes it. Each has its own colour. The list refreshes every 15 seconds.
- **Planets and moons:** **BODIES** shows or hides them. The menu beside it picks the body at the **centre**: it follows the craft's body unless you choose another, and the map shows everything that goes round it. Pick **SUN** for the whole system. Bodies work with Telemachus alone.
- **Maneuver nodes:** an orange diamond where each node burns, and the orbit it makes in orange. The node being drawn up in **MANEUVER PLANNING** (or the one being edited) is shown in dashed white as **DRAFT** before it's sent.
- **Other spheres of influence:** the path is cut where it enters or leaves a body's sphere of influence (SOI), as KSP predicts it, and each part is drawn round its own body. A small square marks each change (**SOI MUN**, **SOI KERBIN**). A dashed outline shows the body where it will be when the craft passes closest, with the time to it. The line under the map says when the craft enters or leaves (**PLAN:** when it's a planned node that takes it there). The current orbit stops where the craft leaves it, and Ap, Pe, AN and DN it won't reach aren't marked. Past the last node it looks one orbit ahead, as KSP does. An impact on another body is marked **IMPACT**.
- **Target:** its orbit in pink (needs a target round the same body). AN and DN then mark where the craft crosses the target's plane, not the equator, and the line under the map gives the relative inclination and the closest approach. When both are in orbit, **CA** marks the closest approach: a ring where the craft will be and a pink dot where the target will be, joined by a dotted line, with the distance. Within 50 km it's bright, with a double white ring; farther off it's drawn dimmer. It follows the planned nodes and looks one orbit past the last; if the craft are drifting apart and that orbit holds no pass, it looks further ahead, an orbit at a time, up to 20 orbits.
- **Ground track:** amber, the current craft's path over the turning surface if it just coasts, fainter for each later orbit. ⚙ sets how many orbits ahead (default 2, or off). It stops at **IMPACT** if the orbit meets the surface; that point is at sea level and ignores drag.

Each map panel keeps its own centre and craft in this browser, so one can follow the craft while another shows the whole system.

## Ground track map

**GROUND TRACK** on the RETRO tab (also in the palette under **TRAJECTORY**) is a flat map of the body the craft is at: longitude across, latitude up and down, a grid every 30°. The latitude and longitude under the pointer show at the top, with the biome and the height of the ground there once they are known.

- **The body:** with kRPC connected, a shaded relief map of the terrain, lit from the north-west: green lowland to brown highland and snow on bodies with a sea, greys and tans on the others; deeper seas darker blue. It fills in a band at a time the first time a body is shown (about 7,200 height readings, then as many biome readings), then this browser keeps it. Without kRPC only the grid is drawn.
- **BIOMES:** tints the map by biome, with each biome's border outlined.
- **Close-up:** an inset in the corner shows about 6° of ground around the landing point (or around the craft when it is on the ground), read on a much finer grid, with a scale bar. The landing point is worked out on these finer heights where it falls inside. **–** on its title bar minimises it to a tab in the corner; click the tab to bring it back.
- **Current craft:** a green ring. Behind it in green, the path it has flown while the map was open (**TRAIL** shows or hides it, **CLEAR TRAIL** forgets it). It starts again for another craft or body, or after a revert.
- **Ground track:** amber, where the craft will pass over if it just coasts: solid for this orbit, dashed and fainter for later ones. ⚙ sets how many orbits ahead (default 2, or off). It ends where the orbit meets the terrain.
- **Landing:** a red cross with the time to go. It uses Telemachus' own prediction while Telemachus gives a time to impact, and otherwise the end of the ground track. The line under the map says which. Neither allows for drag, so in an atmosphere the craft comes down short of it.
- **Other craft and places:** **SURFACE ▾** lists the craft landed or splashed down on this body (needs kRPC), the stock launch sites, and the game's waypoints (contract targets and your own, needs kRPC). Tick the ones to mark. Craft are squares in their own colour, launch sites filled diamonds, waypoints hollow ones. **ALL** and **NONE** change only this body's list; choices for other bodies are kept.

Each map panel keeps its own choices in this browser.

The map works with planet packs such as Real Solar System: body sizes come from kRPC, each saved map is tied to the body's name and size (so a modded Kerbin doesn't reuse the stock one), and the stock launch sites only show on stock Kerbin.

## Driving rovers (ROVER station)

KSP drives wheels with their **own** inputs, wheel throttle and wheel steering, not pitch and yaw. Telemachus's fly-by-wire only sets pitch/yaw/roll and RCS translation, so with it a rover only spins in place on its reaction wheels and never drives. The ROVER station sends real wheel inputs through **kRPC** (enable it in LINK). Mission Control's own keys for this are `v.setWheelThrottle[t]`, `v.setWheelSteer[s]`, `v.setWheelThrottleSteer[t,s]`, `v.wheelThrottle` and `v.wheelSteer`.

- **ARM DRIVE KEYS** switches the keyboard to drive mode: **W/S** forward/back, **A/D** steer, **B** hold brakes, **C** cruise at the current speed, **Caps Lock** gentle (half throttle and steering), **Esc** safes. In drive mode no pitch or yaw is sent, so the reaction wheels don't fight the wheels. Arming on GUIDO switches back to flight keys.
- W/S release a set parking brake; S and B cancel cruise; the cruise set speed can be nudged with − / +.
- **Motor limit** scales the throttle (remembered per browser). The on-screen pedal and wheel spring back to centre.
- **Attitude indicator**: an artificial horizon (not a navball) showing slope (pitch) and tilt (roll), amber from 20° tilt / 20° slope and red from 35° / 30°, plus a heading tape.
- **Drive camera**: its own camera choice, independent of the other stations (pick a hull cam facing forward). Cameras show KSP's active craft.
- **Track**: a north-up breadcrumb trail with a scale bar, and a trip meter; both reset with RESET.
- Turn **SAS off** to steer (it holds heading against the wheels; the SAS lamp blinks while you steer with it on).
- Pitch and roll are the **control part's**: right-click a part that faces forward and choose **Control From Here** (or build the rover in the SPH) so level ground reads 0°/0°.

## Customizing the layout

Click **LAYOUT** in the top bar. Every tab, panel and role can be changed; nothing is fixed in code any more.

**Tabs.** **+ TAB** (end of the tab bar) adds one. Drag tabs to reorder them. **✎** (or a double-click) opens a tab's settings: name, subtitle, which roles see it (SIMSUP is visible only to SIMSUP by default), duplicate, delete.

**Panels.** **+ PANEL** opens the palette of every panel, by category. That includes the navball, map (orbit plot), 3D orbit map, keyboard flying, maneuver planner, switchboards, rover drive and mission ops panels, which can go on any tab, and **EMPTY PANEL**, to build your own. Click a panel to add it, or drag it onto the console. On each panel:
- drag the nameplate to move it: onto another panel's **left or right side** to put it beside that panel, its **top or bottom edge** to put it **above or below**, into a group, or onto a **tab** to send it there. Hold Ctrl to copy instead of move.
- panels placed above or below each other form a **stack**: a column as wide as the panel you dropped on, so several short panels can sit beside a tall one. Drag the stack's right edge (or **⠿ STACK**) to resize or move the whole column. A stack with one panel left disappears on its own. A group's ⚙ can also switch it between side by side and stacked.
- drag the **right edge** for width (1–12 columns) and the **bottom edge** for height. Double-click the bottom edge to go back to automatic height.
- **⚙** opens its settings: title, size, hazard stripe, and its **modules** (below). **⧉** duplicates it. **⇄** moves or copies it to another tab, or to a new one. **✕** deletes it.

**Modules: what's inside a panel.** Every panel is a list of modules, one above the other, and the panels in the palette are presets: they start with the modules the station had, and look the same. In a panel's ⚙ settings, under **MODULES**:
- **▲ ▼** reorder modules, **✕** removes one, and the text box gives it a heading (like ACTION GROUPS on VEHICLE SYSTEMS).
- **⚙** on a module opens its settings: for readouts, list rows, gauges, dials, charts and lamps, a table of items, each with its **data link**, label, format and unit, and more under its own ⚙ (tone, red limits, chart colour, conditions). A panel of one module opens its settings straight away.
- **+ ADD MODULE** adds any module: **readouts** (seven-segment), **list screen**, **strip chart**, **bar gauges**, **dials**, **warning lamps**, **master alarm**, **system switches**, **command buttons**, **guarded switches**, **rotary selector**, **fader**, **text** (note, hint, alert), and every station's own parts: camera, navball, 3D orbit map, orbit plot, maneuver planner, target picker, throttle lever, switchboard, command switches, mission ops and more.
- **RESET MODULES TO PRESET** puts the preset's modules back.

A **data link** is any Telemachus key or a value Mission Control works out, starting with **@**: `@target.closest` (closest approach), `@target.relX` (relative velocity), `@orbit.atmo` (top of the atmosphere), `@link.signal`, `@link.lost` and more. A unit or a text can show values too: `/ {v.crewCapacity:num0}`, `BELOW ATMOSPHERE ({@orbit.atmo:dist})`. Limits (red below / above, full scale) take a number or a key. Lamps, the master alarm, buttons and texts take **conditions**: a key that is true, false, above, below or equal to a number, a word or another key. Strip charts draw a Telemachus key's history, so they can't chart @ values.

Every data-link box (table rows, limits, conditions, rotary and fader keys, a switch's status lamp) has a **▾** button that opens the list of data links: computed @ values first, then the console's keys, then the rest of the live `a.api` catalog when linked. Type in its search box to narrow it by key or name; arrow keys and Enter pick, Esc closes the list. You can still type any key straight into the box.

**Spacers and groups.** **+ SPACER** adds an empty, resizable block, which is invisible when you're not editing. **+ GROUP** adds a framed container with its own 12-column grid. Click panels to select them (Shift-click for more) and **GROUP SELECTED** wraps them. A group moves, copies (⧉, ⇄, Ctrl-drag) and deletes with everything in it. **UNGROUP** dissolves it.

**Command switches.** Add a **COMMAND SWITCHES** panel and press ⚙. Each switch is a toggle (lit when on), a push button or a guarded switch, and each one can be connected to either:
- **a game command**: SAS, RCS, gear, brakes, lights, action groups 1–10, stage, abort, throttle, SAS modes, warp, pause, quicksave/load, MechJeb, or any Telemachus action key with an optional status-lamp key.
- **a part's action** through kRPC: a battery or tank's flow, extend/retract a solar panel, antenna or radiator, a light, reaction wheel, engine, gimbal lock, crossfeed, a fuel cell or a Kerbalism process. Parts are found by name tag (or numbered title) on the craft you follow.

Tick roles to limit who may use a switch.

**Undo** with ↶ / Ctrl+Z (redo: Ctrl+Shift+Z). Delete removes the selection.

**Whose layout.** Everyone starts from the project default, `config/default-ui.json`. The first change makes the layout this browser's own (localStorage `mc.ui.v2`), and teammates arrange theirs independently. **USE DEFAULT** goes back to following the default. **RESET TAB** restores one tab from it. **EXPORT / IMPORT** copies, downloads or loads a layout as JSON. **FACTORY LAYOUT** brings back the original twelve stations. A layout saved by the old version is converted automatically.

**The project default.** On the game PC (the machine running `npm run dev`), **SAVE AS DEFAULT** writes your current layout to `config/default-ui.json`. Every browser that hasn't made its own layout picks it up on its next load, and `npm run package` builds it in. Commit the file to keep it. `npx tsx scripts/make-default-config.ts` resets it to the factory layout. Other computers can't save it: the dev server checks that the request comes from the game PC itself.

**Roles and permissions.** **ROLES & PERMISSIONS** (in the edit bar) lists every role with its name, description and permissions:
- **COMMAND**: send commands (buttons, switches, throttle, keyboard)
- **LEAD**: polls, flight rules, mission start
- **VOTE**: Go/No-Go polls
- **SIMSUP**: the fault engine
- **HIDDEN**: left off the roster
- **BOARDS**: which switchboards the role works
- **ALL TABS**: sees every tab, even tabs open only to other roles. The factory **SINGLE PLAYER** role has it, along with every other permission and switchboard, for playing alone

You can rename roles, add them or delete them (members on a deleted role become OBSERVER). Only a browser on the game PC can change roles; everyone else sees them read-only. Changes apply to everyone at once and are saved in `config/default-ui.json`.

