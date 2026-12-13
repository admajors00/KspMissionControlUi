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
- A few Hullcam parts never get the RPM module (`mumech_hullcam`, `DC_munCam`, and the docking-port cams), so Telemachus can't stream them.

- Each camera appears as `RPMCamera-<prefix><ID>`, e.g. `RPMCamera-ExtCam1`; the switcher shows it as `ExtCam1`.
- Give every camera a different **Camera ID** (right-click the part, **ID +** / **ID −**), preferably in the VAB/SPH. Cameras with the same ID get the same name, so only one of them shows up. Telemachus remembers the name when the part loads, so an ID changed in flight takes effect after a scene change or reload.
- Only cameras on the **active vessel** are listed. A camera answers 503 until it has rendered once; the monitor shows ACQUIRING… until then.

### Running KSP on another machine

In `GameData/Telemachus/Plugins/PluginData/Telemachus/config.xml`:

- Leave `IPADDRESS` at its default (any interface), or set it to the LAN IP.
- Open TCP port `8085` in the firewall.
- (Optional) Set `ALLOWED_ORIGINS` to this app's origin, e.g. `http://192.168.1.20:5173`. That lets the camera *list* load cross-origin. It's only needed when you serve `dist/` from something other than `npm run dev` / `npm run preview`, which relay the list for you.

## Mock server

`mock/server.ts` speaks the same protocol: `+`, `-`, `rate` and `run`, plus `unknown` for unrecognized keys. It flies a three-stage 2D ascent around Kerbin. It also serves three SVG "cameras" (`TelemachusFlightCamera` and two Hullcam-style `RPMCamera-ExtCam1`/`RPMCamera-ExtCam2`) for testing the switcher, and a mock `a.api` list.

To emulate signal states, type `0`–`5` and Enter in its terminal, or call `GET /mock/paused/<code>`.

## Layout

```
src/api/        protocol types, key catalog, WebSocket client (TelemachusClient), cameras
src/state/      zustand store, useTelemetry hooks, command log, ring buffers for charts, layout + camera stores
src/ui/         theme.css, panel, seven-segment, lamps, guarded switch, rotary, throttle, charts, navball (canvas gimbal ball), orbit plot,
                camera monitor, StationGrid (layout editing), data panels + field editor
src/consoles/   the eight MCC stations
mock/           Node mock of the Telemachus datalink
```

Fonts: DSEG7/DSEG14 (SIL OFL), VT323, Share Tech Mono and Stardos Stencil (all via npm, all self-hosted in the build).
