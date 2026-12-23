# MISSION CONTROL — a NASA-punk ground station for Telemachus

## This is completely vibe coded. This is just a fun project with a friend. Don't judge me.

A web-based Mission Control for Kerbal Space Program. Each player sits at their own console (FLIGHT, CAPCOM, EECOM…) in a browser, styled after Apollo-era Mission Control: CRT phosphor screens, seven-segment readouts, caution and warning lamps, and guarded switches.

## Features

- **Twelve stations:** FLIGHT, CAPCOM, BOOSTER, GUIDO, FIDO, EECOM, RETRO, INCO, ROVER, SURGEON, MISSION and the hidden SIMSUP.
- **Live telemetry and commands:** staging, SAS/RCS, action groups, throttle, time warp, a KSP-style navball and keyboard flight control.
- **Orbits:** maneuver node planning, target rendezvous data and a 3D orbit map with ground track.
- **Several craft at once:** each browser can follow and fly its own craft, including driving rovers.
- **Mission operations:** roles, Go/No-Go polls, flight rules, a shared mission log, per-part switchboards, and SimSup-injected failures for the team to diagnose.
- **Live camera feeds** from Hullcam VDS cameras.
- **Editable layout:** add, move, resize and group panels on any tab. Every panel is built from modules (readouts, charts, gauges, dials, lamps, switches, maps, cameras…) whose labels and data you can change, or start from an empty panel.

## Screenshots

<img width="1920" height="1080" alt="image" src="https://github.com/user-attachments/assets/9658a936-09f0-49a1-a5e4-7c73264e552d" />
<img width="1920" height="1080" alt="image" src="https://github.com/user-attachments/assets/c99e2d3e-6987-45e4-9178-ca4862419127" />
<img width="1920" height="1080" alt="image" src="https://github.com/user-attachments/assets/5ca0508b-e28b-4278-8014-d8a56137b561" />
<img width="1920" height="1080" alt="image" src="https://github.com/user-attachments/assets/9641d34c-9450-48ed-b831-931f423115e5" />
<img width="1920" height="1080" alt="image" src="https://github.com/user-attachments/assets/4786f1c0-f339-4e25-92a8-79443c3c22f5" />
<img width="1920" height="1080" alt="image" src="https://github.com/user-attachments/assets/58887779-a14d-40f8-88dc-cd2cdce8cace" />
<img width="1920" height="1080" alt="image" src="https://github.com/user-attachments/assets/b908cacb-742e-4a47-b89f-cb9ff41e368a" />

## Mod dependencies

| Mod | Needed for |
|---|---|
| [Telemachus Reborn](https://github.com/TeaGuild/Telemachus-1) | **Required.** Telemetry and commands |
| [kRPC](https://krpc.github.io/krpc/) 0.8+ | Flying craft other than the active one, rover driving, switchboards, mission ops and failures |
| [Just Read The Instructions](https://github.com/RELMYMathieu/JustReadTheInstructions) + HullcamVDS-Continued | Live camera video (recommended) |
| ModuleManager + RasterPropMonitor + Hullcam VDS | Telemachus camera snapshots (also install `ksp/GameData/TelemachusHullcamFix` from this repo) |
| Kerbalism | SURGEON life-support data |
| KSPCommunityPartModules or kOS | Part name tags (optional; parts are numbered without them) |
| MechJeb | SmartASS controls in GUIDO (optional) |

## Setup

You need [Node.js](https://nodejs.org) on the game PC.

```bash
npm install
npm run dev       # http://localhost:5173
```

1. Start KSP and put a vessel with a powered, active Telemachus antenna on the pad.
2. Open http://localhost:5173, click **LINK** and enter `host:port` (default `localhost:8085`).
3. For kRPC: in KSP's kRPC window set the server protocol to **WebSockets** (port `50001`) and start it. Turn on **Simulate In Background** in KSP's settings. Mission Control enables kRPC by itself when it answers.
4. For JRTI video: turn on auto-stream in JRTI (**Ctrl+Alt+F8**). Mission Control picks it up on port `8080`.

Friends on the same network open `http://<game-pc-ip>:5173`. For friends elsewhere, see [Multiplayer and remote play](docs/MULTIPLAYER.md).

No KSP handy? `npm run mock` runs a fake game to try the UI against.

## More docs

- [User guide](docs/USER_GUIDE.md): stations, keyboard shortcuts, navball, maneuvers, 3D map, rovers, layout editing
- [Mission operations](docs/MISSION_OPS.md): roles, polls, switchboards, failures
- [Multiplayer and remote play](docs/MULTIPLAYER.md): several craft, other PCs, Tailscale, Cloudflare
- [Cameras](docs/CAMERAS.md): Hullcam VDS and JRTI setup
- [Development](docs/DEVELOPMENT.md): packaging without Node, protocol, architecture, mock server
