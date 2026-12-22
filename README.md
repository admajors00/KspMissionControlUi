# MISSION CONTROL — a NASA-punk ground station for Telemachus

## This is completely vibe coded. This is just a fun project with a friend. Don't judge me.
A standalone web console for the [Telemachus](https://github.com/TeaGuild/Telemachus-1) Kerbal Space Program plugin. It streams telemetry and sends commands to the spacecraft over Telemachus's `/datalink` WebSocket. It's styled after an Apollo-era Mission Control console: CRT phosphor screens, seven-segment readouts, caution and warning lamps, and guarded switches.


## Screenshots
<img width="1920" height="1080" alt="image" src="https://github.com/user-attachments/assets/9658a936-09f0-49a1-a5e4-7c73264e552d" />
<img width="1920" height="1080" alt="image" src="https://github.com/user-attachments/assets/c99e2d3e-6987-45e4-9178-ca4862419127" />
<img width="1920" height="1080" alt="image" src="https://github.com/user-attachments/assets/5ca0508b-e28b-4278-8014-d8a56137b561" />
<img width="1920" height="1080" alt="image" src="https://github.com/user-attachments/assets/9641d34c-9450-48ed-b831-931f423115e5" />
<img width="1920" height="1080" alt="image" src="https://github.com/user-attachments/assets/4786f1c0-f339-4e25-92a8-79443c3c22f5" />
<img width="1920" height="1080" alt="image" src="https://github.com/user-attachments/assets/58887779-a14d-40f8-88dc-cd2cdce8cace" />
<img width="1920" height="1080" alt="image" src="https://github.com/user-attachments/assets/b908cacb-742e-4a47-b89f-cb9ff41e368a" />





## Quick start

```bash
npm install
npm run dev       # http://localhost:5173
```

In the mock, open **CAPCOM** or **BOOSTER**, lift the STAGE guard and flip the switch, then push the throttle to FULL.

To fly for real, start KSP with Telemachus installed and put a vessel with a powered, active Telemachus antenna on the pad. Then click **LINK** and enter `host:port` (the default is `localhost:8085`).

Other scripts:

- `npm test`: Vitest unit tests (protocol client, formatters).
- `npm run build`: builds static files into `dist/`, using relative paths. You can host them anywhere or open them from a file share.

## Stations

| Tab | Role | Highlights |
|---|---|---|
| FLIGHT | Overview | Altitude, velocity, Ap/Pe, strip charts, caution and warning panel, camera feed, STAGE and ABORT |
| CAPCOM | Command | SAS, RCS, gear, brakes, lights, AG1–10, uplink/downlink log, raw command line, critical commands (quicksave/quickload/revert) |
| BOOSTER | Propulsion | Throttle lever, ΔV and per-stage table, mass, consumables gauges |
| GUIDO | Guidance | KSP-style navball with prograde/normal/radial markers, SAS mode rotary switch, MechJeb SmartASS, keyboard/fly-by-wire manual control |
| FIDO | Flight dynamics | Orbital elements, orbit plot (the **3D ORBIT MAP** is in the palette), target (pick another craft, listed with its situation, or a body; craft need kRPC), maneuver planning (draw up and edit nodes) and the maneuver node list |
| EECOM | Environment | Pressures, temperatures, thermal margins, EC, crew |
| RETRO | Time and landing | MET/UT clocks, time-warp rotary switch, pause, impact prediction |
| INCO | Comms and API | Link state, downlink rate, CommNet, `a.mods`, live `a.api` catalog with a click-to-watch list, comms switchboard |
| ROVER | Surface drive | Wheel throttle/steering through kRPC, car-style attitude indicator, drive camera, cruise control, track |
| SURGEON | Life support | Kerbalism supplies and wastes with time remaining, life-support switchboard |
| MISSION | Control room | Crew roster, Go/No-Go polls, flight rules, anomaly reports, mission clock, mission log and debrief |
| SIMSUP | Faults (hidden) | Only on the SIMSUP console: arms failures, watches the team's response, publishes the debrief |

EECOM, BOOSTER and INCO also have **switchboards** (see Mission operations below).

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

## Navball

GUIDO's attitude indicator works like KSP's navball: a gimbal ball that turns in heading, pitch and roll, with the fixed yellow vessel chevron, a heading readout and a speed readout.

![Navball with prograde, normal and radial markers](docs/navball-markers.png)

- **Markers:** prograde / retrograde (yellow-green), normal / anti-normal (magenta) and radial out / in (cyan), worked out from Telemachus's orbit vectors `o.pos` and `o.vel`. Normal and radial come from the orbit, as in KSP.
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

## Target

**TARGET** picks another craft (needs kRPC) or a body, and shows its range and relative velocity. When the target goes round the same body as the craft, the relative velocity is also split into **X RADIAL**, **Y NORMAL** and **Z PROGRADE**: the craft's velocity relative to the target, along the same axes as a maneuver node, so a node with the opposite numbers burned now would cancel it. When both are in orbit it adds the **closest approach**, the **time to it** and the **relative inclination** of the two orbits. The approach follows the planned nodes, as on the 3D map. These are worked out in the browser from both orbits.

## 3D orbit map

Add **3D ORBIT MAP** from the palette (**LAYOUT → + PANEL → TRAJECTORY**). It draws orbits, tilted as they really are, round a wireframe globe. Drag to turn it, scroll or **+ / −** to zoom. **FIT ALL** takes in every orbit shown; **RESET VIEW** goes back to the craft.

- **Current craft:** green, dashed where the orbit passes behind or under the surface, with Ap, Pe and the ascending / descending nodes (AN, DN). Escape trajectories are drawn as an open curve. On the ground only its position is shown.
- **Other craft:** **CRAFT ▾** lists every craft in flight; tick the ones to show (needs kRPC). Each has its own colour. The list refreshes every 15 seconds.
- **Planets and moons:** **BODIES** shows or hides them. The menu beside it picks the body at the **centre**: it follows the craft's body unless you choose another, and the map shows everything that goes round it. Pick **SUN** for the whole system. Bodies work with Telemachus alone.
- **Maneuver nodes:** an orange diamond where each node burns, and the orbit it makes in orange. The node being drawn up in **MANEUVER PLANNING** (or the one being edited) is shown in dashed white as **DRAFT** before it's sent.
- **Target:** its orbit in pink (needs a target round the same body). AN and DN then mark where the craft crosses the target's plane, not the equator, and the line under the map gives the relative inclination and the closest approach. When both are in orbit, **CA** marks the closest approach: a ring where the craft will be and a pink dot where the target will be, joined by a dotted line, with the distance. Within 50 km it's bright, with a double white ring; farther off it's drawn dimmer. It follows the planned nodes and looks one orbit past the last; if the craft are drifting apart and that orbit holds no pass, it looks further ahead, an orbit at a time, up to 20 orbits.
- **Ground track:** amber, the current craft's path over the turning surface if it just coasts, fainter for each later orbit. ⚙ sets how many orbits ahead (default 2, or off). It stops at **IMPACT** if the orbit meets the surface; that point is at sea level and ignores drag.

Each map panel keeps its own centre and craft in this browser, so one can follow the craft while another shows the whole system.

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

## Mission operations (roles, polls, failures)

For a mission flown by a team, each person at their own browser on their own console. Everything here needs kRPC (LINK → ENABLE KRPC) and the dev or preview server (`npm run dev` / `npm run preview`), which hosts the shared **ops hub** on `/__ops`. The packaged, Telemachus-served build runs without it, solo.

**Join.** A browser that has never joined is asked to pick a name and a console when it opens the app. To change later, click **JOIN MISSION** in the top bar and pick a name and a console. Roles decide who works each switchboard (EECOM power, BOOSTER propellant, INCO comms, EECOM/SURGEON life support) and who answers polls. With nobody on a console, anyone may work its board. With nobody on FLIGHT, anyone may lead. These are the default roles: names and permissions are editable from the game PC (see *Roles and permissions* under [Customizing the layout](#customizing-the-layout)). A role without the COMMAND permission (OBSERVER, SIMSUP) can't send commands to the craft.

**MISSION station.** Shows:
- the crew roster and mission clock (FLIGHT starts it);
- the **Go/No-Go** board: FLIGHT calls a poll, every console answers GO / NO-GO / STANDBY, and a banner nags the consoles that haven't;
- **flight rules**, written by FLIGHT;
- **anomaly reports**;
- the shared **mission log**, which exports to CSV.

**Switchboards** (EECOM, BOOSTER, INCO, SURGEON) list the followed craft's parts with the switches KSP really has:
- **flow on/off** (isolates a bank or tank);
- **crossfeed** and **transfers** between parts;
- solar panels, fuel cells, reaction wheels, lights, radiators, engines (on/off, gimbal lock, thrust limit), antennas and Kerbalism processes.

Each board also shows craft totals and their **rate** (units/s over the last 12 s, isolated parts included). These are tools, not repair buttons: faults are diagnosed and worked around. On **HARD** difficulty, part levels are hidden and only craft totals show, so a fault must be found by isolation tests.

**SIMSUP** (the hidden simulation supervisor) arms failures on any craft:
- **When:** now, at a mission time (the craft's MET), at a random time in a window, or on an event (reaching orbit, the first burn after orbit, altitude above/below, entering an SOI, landing).
- **Which:** a chosen scenario and part, or "random" (a scenario and part that fit the craft).

The team never sees a fault. They see symptoms, report them, and act. SimSup sees each fault's timeline: started, first report, first action, isolated, cleared. **PUBLISH DEBRIEF** reveals it to everyone in the mission log. The **brownout cascade** option shuts a craft's reaction wheels down below 10 % charge, until it's back over 25 %.

| Scenario | What happens | Needs |
|---|---|---|
| Battery short | The bank bleeds charge while it's on the bus; isolating it stops the bleed (isolated 30 s = fixed) | An FTE-1 drain valve on the bank that can drain ElectricCharge |
| Dead battery bank | The bank's flow is cut and stays cut | — |
| Solar panel jammed | A deployable panel retracts and stays retracted | A deployable panel |
| Fuel cell failure | A resource converter stops and won't restart | A fuel cell / converter |
| Propellant leak | A tank drains overboard until it's empty; save what you can by transferring it out | An FTE-1 drain valve on the tank |
| Engine gimbal stuck | The gimbal locks | A gimballed engine |
| Engine failure | The engine shuts down and won't relight | An engine |
| Reaction wheel failure | The wheel stops and won't restart | A reaction wheel |
| Antenna failure | A deployable antenna retracts and won't extend | A deployable antenna |
| Radiator jammed | A deployable radiator retracts | A deployable radiator |
| Life-support process failure | A Kerbalism process (scrubber, recycler) stops and won't restart | Kerbalism |

"Broken part" faults are held: the engine re-applies them every second, so switching the part back doesn't work until SimSup clears the fault ("repaired"). Each scenario is one small object in `server/fault/scenarios/`; adding one is one more `register(...)` line in `server/fault/registry.ts`.

**Setting up a craft for faults (in the VAB/SPH):**
- **Tag** batteries, tanks and other parts (right-click → name tag) so everyone can call them by name: `battery-A`, `tank-3`, `dish`. Name tags come from the **KSPCommunityPartModules** or **kOS** mod (either one, from CKAN). Without them everything still works: identical parts are numbered instead (`Z-200 Battery Bank #1`, `#2`, in the craft's part order).
- To make a bank or tank able to **short or leak**, fit it with an **FTE-1 Drain Valve**. The valve drains the part it's attached to; the fault engine opens and closes it. KSP decides which resources a valve can drain; if it can't drain ElectricCharge, SimSup won't offer a short on that bank.

**Starting the fault engine.** On the SIMSUP console, enter the kRPC address as the **dev server** sees it (`localhost` when KSP runs on the same PC) and press CONNECT. It opens its own kRPC connection ("Mission Control Fault Engine"), so leave kRPC's auto-accept on or accept it in KSP.

**Kerbalism.** SURGEON (and the life switchboard) read Kerbalism's resources: Food, Water, Oxygen, CO₂, Nitrogen and wastes. They show how long each lasts at the current rate, and the process switches (Kerbalism `ProcessController` modules). Radiation and stress live inside Kerbalism and aren't available through kRPC.

**Not yet checked in KSP** (built and tested against the mock; check them in a real flight):
- whether the FTE-1 drain valve can drain ElectricCharge;
- the field names Kerbalism's process controller uses (`running`, `title`);
- the crossfeed toggle's button names ("Enable/Disable Crossfeed");
- kRPC's resource transfers between specific parts.

## Playing with people on other networks

The page opens straight connections from each browser to the game PC: the app on **5173**, Telemachus on **8085**, kRPC WebSockets on **50001** and JRTI video on **8080**. None of them has a login, so don't open these ports to the whole internet. Use **[Tailscale](https://tailscale.com)** (free) instead: a private network between invited computers, so all four ports work as if everyone were on your LAN.

1. Install Tailscale on the game PC and sign in. To bring in friends, either have them join your tailnet or use **Share** on the game PC in the Tailscale admin console; they accept with their own Tailscale account and see only that PC. Each friend installs Tailscale too.
2. Note the game PC's Tailscale IP (`100.x.y.z`, in the Tailscale menu).
3. **kRPC** (in KSP, kRPC window → WebSockets Server, stop it first, or in `GameData/kRPC/PluginData/settings.cfg` while KSP is closed): set the address to `0.0.0.0` (or the Tailscale IP), and the allowed origins to `localhost,http://100.x.y.z:5173`. kRPC refuses host names other than localhost or the machine's name, so friends use the IP, not the `*.ts.net` name.
4. **Telemachus** already listens on every address (`IPADDRESS` `-1` in its `config.xml`). JRTI serves other devices as it is.
5. On the game PC run `npm run dev` (it listens on every network interface). If Windows Firewall asks, allow Node.js and KSP on private networks, or add inbound rules for TCP 5173, 8085, 8080 and 50001.
6. Friends open **`http://100.x.y.z:5173`**. With nothing saved, the app points Telemachus, kRPC and the cameras at the PC that served the page. A browser that used the app before keeps its saved address: change it under **LINK**.

The SimSup fault engine runs inside the dev server on the game PC, so its CONNECT address stays `localhost`.

**A public address (Cloudflare tunnel).** A tunnel such as `cloudflared` can forward an HTTPS host name to port 5173, so friends need nothing installed. Only the web port is forwarded, so the app sends Telemachus, kRPC and JRTI through the dev server (`/__game/...`) whenever the page is HTTPS and the game host is the page's own host. Put **Cloudflare Access** in front of it, because the app has no login. Visitors through the tunnel never count as the game PC, so they can't save the default layout or edit roles.

## Customizing the layout

Click **LAYOUT** in the top bar. Every tab, panel and role can be changed; nothing is fixed in code any more.

**Tabs.** **+ TAB** (end of the tab bar) adds one. Drag tabs to reorder them. **✎** (or a double-click) opens a tab's settings: name, subtitle, which roles see it (SIMSUP is visible only to SIMSUP by default), duplicate, delete.

**Panels.** **+ PANEL** opens the palette of every panel, by category. That includes the navball, map (orbit plot), 3D orbit map, keyboard flying, maneuver planner, switchboards, rover drive and mission ops panels, which can now go on any tab. Click a panel to add it, or drag it onto the console. On each panel:
- drag the nameplate to move it: onto another panel's **left or right side** to put it beside that panel, its **top or bottom edge** to put it **above or below**, into a group, or onto a **tab** to send it there. Hold Ctrl to copy instead of move.
- panels placed above or below each other form a **stack**: a column as wide as the panel you dropped on, so several short panels can sit beside a tall one. Drag the stack's right edge (or **⠿ STACK**) to resize or move the whole column. A stack with one panel left disappears on its own. A group's ⚙ can also switch it between side by side and stacked.
- drag the **right edge** for width (1–12 columns) and the **bottom edge** for height. Double-click the bottom edge to go back to automatic height.
- **⚙** opens its settings: title, size, hazard stripe, and what's inside (data fields, switchboard kind, switches, note text). **⧉** duplicates it. **⇄** moves or copies it to another tab, or to a new one. **✕** deletes it.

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

## How it talks to Telemachus

- **Everything goes over the WebSocket** `ws://host:port/datalink`. Telemachus doesn't check the origin of WebSocket connections, so this standalone app needs no plugin config changes. Subscriptions are sent as `{"+":[…], "-":[…], "rate":ms}`, and commands as `{"run":["f.stage"]}`.
- **Command results:** a command resolves with the value from the next push that carries it. `f.*` and `mj.*` actions reply with a `p.paused`-style code (0 = OK). The CAPCOM log shows each command as ACK or NAK with the reason.
- **Toggles send an explicit state.** For example, `f.sas[true]` is computed from live `v.sasValue`, so network lag can't cause a double toggle.
- **`p.paused` codes** (1 paused, 2 no power, 3 antenna off, 4 no antenna, 5 not in flight) light annunciators and inhibit flight controls. Time warp and pause stay available.
- **Guarded commands:** STAGE, ABORT, QUICKSAVE, QUICKLOAD and REVERT sit behind a two-step cover-and-switch. ABORT, QUICKLOAD and REVERT also need a second flip within 2 s. On the raw command line, these commands need a second **CONFIRM** press.
- **Cameras:** `/telemachus/cameras/<name>` snapshots load through an `<img>` tag, double-buffered so a refresh or a source switch never flashes black. Each monitor has a source switcher (buttons, ◀ ▶, or a menu when there are more than six cameras) and a frame-rate selector (0.5–4 FPS); its choice is remembered. The camera list is re-read every 10 s, so hull cams that come online show up. The list endpoint sends no CORS headers unless `ALLOWED_ORIGINS` includes this page, so when the browser can't read it directly, the app asks the Vite dev/preview server for it instead (`/__telemachus/cameras?hp=host:port`, see `vite.config.ts`); this needs no Telemachus config change. If you host `dist/` on another web server, that relay isn't there: set `ALLOWED_ORIGINS`, or add cameras by name with **+ CAM**.
- **Strip charts** plot against arrival time, not game UT, so pause, time warp and revert/quickload can't scramble them. A trace starts at the left edge and fills to the right; once the 120 s window is full it scrolls smoothly, newest sample at the right edge. A loss of signal over 3 s leaves a gap in the trace, and a backwards UT jump (revert/quickload) starts a fresh trace.

### Hullcam VDS cameras

Telemachus doesn't read Hullcam VDS directly. It picks up hull cameras through **RasterPropMonitor**: Hullcam VDS's ModuleManager patches give its camera parts RPM's `JSIExternalCameraSelector` module (only when RPM is installed), and Telemachus's `rpm-camera-support.cfg` patch adds its capture module to every part that has it. So you need **ModuleManager + RasterPropMonitor + Hullcam VDS + Telemachus**, plus one fix:

- **Install `ksp/GameData/TelemachusHullcamFix`** from this repo into KSP's `GameData`. Telemachus's patch runs in ModuleManager's early pass, before Hullcam VDS has added the RPM module to its cameras, so on its own it only catches RPM's two camera parts. This patch reapplies it in the `:FINAL` pass. To check it worked, search `GameData/ModuleManager.ConfigCache` for `RasterPropMonitorCamera`: the Hullcam parts (`hc_navcam`, `aerocam`, …) should have it.
- **Feeds that look backwards:** Telemachus aims its snapshot along the part's own axes and ignores the camera transform Hullcam's RPM patch names, so the "new" Hullcam parts that look along the part's −Z axis (**DC_RoverCam / NavCam, DC_smallCam, DC_smallCam_Wide, DC_TurretCam, DC_aerocam2 and its 180 variant**) stream what's *behind* them. `TelemachusHullcamFix/telemachus-hullcam-direction.cfg` turns those views around (restart KSP after installing). It also changes how RasterPropMonitor's in-cockpit screens show those cameras; delete the file to undo.
- A few Hullcam parts never get the RPM module (`mumech_hullcam`, `DC_munCam`, and the docking-port cams), so Telemachus can't stream them.

- Each camera appears as `RPMCamera-<prefix><ID>`, e.g. `RPMCamera-ExtCam1`; the switcher shows it as `ExtCam1`.
- Give every camera a different **Camera ID** (right-click the part, **ID +** / **ID −**), preferably in the VAB/SPH. Cameras with the same ID get the same name, so only one of them shows up. Telemachus remembers the name when the part loads, so an ID changed in flight takes effect after a scene change or reload.
- Only cameras on the **active vessel** are listed. A camera answers 503 until it has rendered once; the monitor shows ACQUIRING… until then.

### Live video with JRTI (recommended for Hullcam cameras)

Telemachus's camera snapshots are fixed at 300×300, about one frame a second, and only cover KSP's active craft. The [**Just Read The Instructions**](https://github.com/RELMYMathieu/JustReadTheInstructions) mod (JRTI, MIT licence) streams Hullcam VDS cameras as live MJPEG video instead. Defaults are 1280×720 at up to 30 FPS. It streams cameras on **every loaded craft**, through Hullcam's own camera, so feeds face the way Hullcam does. Mission Control uses it as a second camera source:

1. Install JRTI (CKAN: `JustReadTheInstructions`, or SpaceDock / GitHub). It needs HullcamVDS-Continued.
2. In flight, open JRTI's settings with **Ctrl+Alt+F8** and turn on **auto-stream new cameras**, or open cameras one by one with **Ctrl+Alt+F7**. Max FPS, resolution and JPEG quality are set there too; each camera costs about as much GPU as the game's own view.
3. In Mission Control, **LINK → JRTI**. The host defaults to the Telemachus host and the port to `8080`. Until you change its checkbox, JRTI turns itself on whenever it answers (checked when the page opens and each time Telemachus connects).

Every camera monitor then lists JRTI cameras first, with a ZOOM (field of view) control and FULL / PREVIEW stream size. Monitors you haven't pointed anywhere yet switch to the first JRTI camera by themselves. Telemachus cameras stay in the list. Camera names come from Hullcam; give cameras names that include the craft (JRTI's part menu has a name field), so each person can find theirs.

How it connects:
- Video loads straight from JRTI in an `<img>` tag, from any device.
- JRTI only lets pages served from `localhost` read its camera list or change zoom. From other devices, `npm run dev` / `npm run preview` relay those calls (`/__jrti/...`, see `vite.config.ts`).
- With the packaged build served by Telemachus, other devices can't read the list, so use the dev or preview server for that.
- JRTI answers anyone who can reach port 8080. Keep it on your own network, and turn on its control key if others shouldn't change camera settings.

### Running KSP on another machine

In `GameData/Telemachus/Plugins/PluginData/Telemachus/config.xml`:

- Leave `IPADDRESS` at its default (any interface), or set it to the LAN IP.
- Open TCP port `8085` in the firewall.
- (Optional) Set `ALLOWED_ORIGINS` to this app's origin, e.g. `http://192.168.1.20:5173`. That lets the camera *list* load cross-origin. It's only needed when you serve `dist/` from something other than `npm run dev` / `npm run preview`, which relay the list for you.

## Flying several craft at once (kRPC)

Telemachus only sees KSP's **active** craft. With the [kRPC](https://krpc.github.io/krpc/) mod (0.8.0 or later, KSP 1.12) installed as well, each browser can follow **its own craft**: one person flies the active rocket, a friend on another computer flies a satellite or a second rocket, at the same time.

**Set up**

1. Install kRPC into `GameData`. In KSP, open the kRPC window (toolbar button), **Edit** the server, and set **Protocol** to **WebSockets** (port `50001`). Start the server. Tick **Auto-start server** if you want it every session.
2. KSP settings → General → turn on **Simulate In Background** (otherwise craft other than the active one stop responding to input).
3. In Mission Control, open **LINK**, tick **ENABLE KRPC**, and connect. Until you change that checkbox yourself it's ticked for you whenever kRPC answers (checked when the page opens and each time Telemachus connects). The kRPC host defaults to the Telemachus host. A green **KRPC** lamp shows it's up.
4. Click the craft name in the top bar to open **CRAFT SELECTION**:
   - **FOLLOW** a craft: this browser's telemetry, commands and keyboard control go to that craft. The top bar shows **REMOTE** when it isn't KSP's active craft. The choice is remembered per browser.
   - **FOLLOW KSP'S ACTIVE CRAFT** (the default) behaves exactly as before.
   - **MAKE ACTIVE** switches KSP's focus (camera, staging) to a craft.
   - **PHYSICS** raises how far from the active craft a craft stays fully simulated. KSP puts craft **on rails** past 350 m in orbit (about 2.25 km landed or flying). A craft on rails ignores input and the top bar shows **ON RAILS**.

**For a friend on another computer:** in the kRPC server settings set **Address** to **Any**, open TCP port `50001` (and `8085` for Telemachus) in the firewall, and add their page's origin (e.g. `http://192.168.1.30:5173`) to the server's **Allowed origins**. Consider turning off **Auto-accept new clients** so KSP asks before a new connection is allowed.

**What still needs the active craft** (KSP or kRPC limits, not this app): staging, maneuver nodes, precision mode and trims are refused for other craft with "MAKE IT ACTIVE FIRST". Cameras always show the active craft (the monitor says so). Time warp and pause are shared by everyone. Data fields that kRPC can't provide go blank for a remote craft instead of showing the active craft's numbers.

Worth checking in game after an update: kRPC's roll sign (converted so the navball matches Telemachus) and the frame of `o.pos`/`o.vel`.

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

`mock/server.ts` speaks the same protocol: `+`, `-`, `rate` and `run`, plus `unknown` for unrecognized keys. It flies a three-stage 2D ascent around Kerbin. It also serves three SVG "cameras" (`TelemachusFlightCamera` and two Hullcam-style `RPMCamera-ExtCam1`/`RPMCamera-ExtCam2`) for testing the switcher, and a mock `a.api` list.

To emulate signal states, type `0`–`5` and Enter in its terminal, or call `GET /mock/paused/<code>`. To skip the ascent, `GET /mock/orbit` puts the rocket in a 100 km circular orbit (`/mock/orbit/<metres>` for another height); `/mock/orbit?rendezvous` puts it a few hundred metres from meeting Relay Sat 1 where their orbits cross.

It also runs a **mock kRPC server** on `ws://localhost:50001` (`mock/krpc.ts`, protobuf over WebSockets, protocol 2), sharing the same simulation. Craft 1–3 have **parts** (batteries, tanks, panels, wheels, antennas, drain valves, a fuel cell, a crewed cabin with a Kerbalism-style scrubber) with a simple power and resource simulation (`mock/parts.ts`), so switchboards and faults can be tried without KSP. It has four craft: the simulated rocket (active), a second rocket **Kerbal X-2** on a pad 300 m away, **Relay Sat 1** in a 100 km orbit tilted 51.6° (on rails unless you raise its physics range or make it active), and **Rover R-1**, a drivable rover on rolling hills 190 m from the pad. Open two browser windows, enable kRPC in each, and follow a different craft in each. `src/core/links/krpc/krpc.integration.test.ts` runs the real kRPC client against it.

A **mock JRTI** runs on `http://localhost:8080` (`mock/jrti.ts`). It has two cameras, the rover's NavCam and a pad camera looking east. Each renders a live view from its craft's real position and attitude, with the other craft drawn at their true bearings. Enable it with LINK → JRTI.

## Layout

```
shared/         used by the browser and the server: ops protocol and roles, parts model, kRPC session, bodies, resources, layout model
src/core/       no React: API keys and protocol, game links (links/krpc, links/telemachus), camera sources, layout store, services
src/app/        composition root (services.ts), wiring between services, hooks, definePanel and the FeatureModule contract
src/ui/         plain components: seven-segment, lamps, guarded switch, throttle, charts, navball, orbit plot, theme.css
src/widgets/    components that read telemetry themselves (strip chart, system toggles, event log)
src/features/   one folder per feature (booster, guido, rover, switchboard, simsup…), one file per panel
src/layout/     panel registry, the tab grid and the layout editor
src/shell/      top bar, tab bar, status bar and the LINK, craft and join dialogs
config/         default-ui.json: the project default layout and roles (written by SAVE AS DEFAULT and role edits)
server/ops/     ops hub (WebSocket /__ops in the dev server), its message handlers and pure mission state
server/http/    relays, config endpoints and game gateway for the dev server
server/config/  reading/writing config/default-ui.json, game-PC detection
server/fault/   fault engine, scenario registry and scenarios, kRPC GameActions adapter
mock/           Node mock of the Telemachus datalink, plus mock kRPC (krpc.ts, krpcWorld.ts) and JRTI (jrti.ts) servers
test/           layer rules, a render test of every panel, and tests of the services together
```

To add a panel, write it with `definePanel` in a feature folder and list it in that folder's `index.ts`. A new feature is a folder
plus one line in `src/features/index.ts`.

Fonts: DSEG7/DSEG14 (SIL OFL), VT323, Share Tech Mono and Stardos Stencil (all via npm, all self-hosted in the build).
