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
| FIDO | Flight dynamics | Orbital elements, orbit plot, target, maneuver node uplink and delete |
| EECOM | Environment | Pressures, temperatures, thermal margins, EC, crew |
| RETRO | Time and landing | MET/UT clocks, time-warp rotary switch, pause, impact prediction |
| INCO | Comms and API | Link state, downlink rate, CommNet, `a.mods`, live `a.api` catalog with a click-to-watch list |

Keyboard shortcuts:

- `Alt+1…8` switches stations.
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
- **Speed mode:** **AUTO** uses surface mode on the ground and low in the atmosphere (below half the atmosphere height) and orbit mode above, like KSP. **SURFACE** / **ORBIT** force one. In surface mode prograde follows velocity relative to the ground (the body's rotation is removed using its sidereal period from `src/api/bodies.ts`).
- **Roll convention:** Telemachus's `n.roll` is Unity's `eulerAngles.z`, positive = left wing down. A VAB rocket on the pad reports about -90°, so the ball shows east on the right, as KSP does.
- **Control gauges:** while keyboard control is armed, the pointers around the ball show the pitch / yaw / roll being sent.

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

Click **LAYOUT** in the top bar to edit the open station. Out of the box every station looks as shipped; your changes are saved in this browser (`localStorage`, key `mc.layout.v1`).

- **Move** a panel by dragging its nameplate onto another panel, or with ◀ ▶.
- **Resize** with − / + (width in grid columns, 3–12).
- **Hide** with ✕. Hidden panels are listed in the edit bar; click one to bring it back. ✕ deletes panels you added.
- **Edit fields** with ✎ on data panels (FLIGHT summary and trajectory, EECOM atmosphere, RETRO landing prediction, and any panel you add). In the editor you can reorder fields, change labels, formats, units and alarm limits, switch a field between big readout, readout, list row, strip chart and bar gauge, and add any Telemachus key. The key picker lists the curated keys plus the live `a.api` catalog when linked. **RESET TO DEFAULT** restores the shipped fields.
- **Add panels**: **+ DATA PANEL**, **+ STRIP CHART** or **+ CAMERA** (a second monitor can watch a different camera).
- **RESET STATION** restores one station; **EXPORT / IMPORT** copies the whole layout as JSON (back it up, move it to another PC, or reset everything).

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
3. In Mission Control, **LINK → JRTI**. The host defaults to the Telemachus host and the port to `8080`.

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
3. In Mission Control, open **LINK**, tick **ENABLE KRPC**, and connect. The kRPC host defaults to the Telemachus host. A green **KRPC** lamp shows it's up.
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
   │  only knows TelemetrySource + CommandSink  (src/links/types.ts)
   ▼
state/store.ts ── getClient() ──▶ LinkRouter            (src/links/LinkRouter.ts)
                                     │ policy: routing.ts (pure functions, unit-tested)
                       ┌─────────────┴─────────────┐
                 TelemachusLink                 KrpcLink (facade)
            (wraps TelemachusClient)   ├ KrpcConnection   session lifecycle + backoff
                                       ├ CraftTracker     craft list, selection, active craft
                                       ├ KrpcTelemetry    keys → kRPC streams (TelemetryRegistry)
                                       └ KrpcCommands     commands → kRPC calls (CommandRegistry)
hub.ts — composition root: builds the links and wires them together
```

- **Single responsibility:** each class above does one job: connecting, tracking craft, streaming, commanding, routing.
- **Open/closed:** Telemachus keys map to kRPC in `telemetryMap.ts` and `commandMap.ts` registries. Supporting another key is one `register(...)` line; no class changes.
- **Liskov:** `LinkRouter`, `TelemachusLink` and `KrpcLink` are all `TelemetrySource`/`CommandSink`. Consoles can't tell which one they talk to.
- **Interface segregation:** small interfaces (`TelemetrySource`, `CommandSink`, `LinkStatus`, `CraftDirectory`); the craft picker only gets a `CraftDirectory`.
- **Dependency inversion:** high-level code depends on those interfaces. `KrpcLink` takes its session opener and selection store as parameters, so tests drive it with the mock server or fakes.

Routing rules: kRPC answers every key and command it maps, for the followed craft. Telemachus answers the rest, but only while this browser follows the active craft, because it can't see any other. Game-wide keys (`t.*`, `a.*`, `b.*`, `m.*`) always go to Telemachus.

## Mock server

`mock/server.ts` speaks the same protocol: `+`, `-`, `rate` and `run`, plus `unknown` for unrecognized keys. It flies a three-stage 2D ascent around Kerbin. It also serves three SVG "cameras" (`TelemachusFlightCamera` and two Hullcam-style `RPMCamera-ExtCam1`/`RPMCamera-ExtCam2`) for testing the switcher, and a mock `a.api` list.

To emulate signal states, type `0`–`5` and Enter in its terminal, or call `GET /mock/paused/<code>`.

It also runs a **mock kRPC server** on `ws://localhost:50001` (`mock/krpc.ts`, protobuf over WebSockets, protocol 2), sharing the same simulation. It has four craft: the simulated rocket (active), a second rocket **Kerbal X-2** on a pad 300 m away, **Relay Sat 1** in a 100 km orbit (on rails unless you raise its physics range or make it active), and **Rover R-1**, a drivable rover on rolling hills 190 m from the pad. Open two browser windows, enable kRPC in each, and follow a different craft in each. `src/links/krpc/krpc.integration.test.ts` runs the real kRPC client against it.

A **mock JRTI** runs on `http://localhost:8080` (`mock/jrti.ts`). It has two cameras, the rover's NavCam and a pad camera looking east. Each renders a live view from its craft's real position and attitude, with the other craft drawn at their true bearings. Enable it with LINK → JRTI.

## Layout

```
src/api/        protocol types, key catalog, WebSocket client (TelemachusClient), cameras
src/links/      link interfaces, LinkRouter + routing policy, hub (composition root), Telemachus adapter
src/cameras/    camera sources: CameraSource interface, Telemachus snapshots, JRTI MJPEG streams
src/links/krpc/ kRPC session, connection, craft tracker, telemetry/command registries and maps, KrpcLink
src/state/      zustand store, useTelemetry hooks, command log, ring buffers for charts, layout + camera stores,
                keyboard control schemes (manual.ts flight, drive.ts rover, controlScheme.ts picks one)
src/ui/         theme.css, panel, seven-segment, lamps, guarded switch, rotary, throttle, charts, navball (canvas gimbal ball), orbit plot,
                camera monitor, StationGrid (layout editing), data panels + field editor
src/consoles/   the eight MCC stations
mock/           Node mock of the Telemachus datalink, plus mock kRPC (krpc.ts, krpcWorld.ts) and JRTI (jrti.ts) servers
```

Fonts: DSEG7/DSEG14 (SIL OFL), VT323, Share Tech Mono and Stardos Stencil (all via npm, all self-hosted in the build).
