# Cameras

## Hullcam VDS cameras

Telemachus doesn't read Hullcam VDS directly. It picks up hull cameras through **RasterPropMonitor**: Hullcam VDS's ModuleManager patches give its camera parts RPM's `JSIExternalCameraSelector` module (only when RPM is installed), and Telemachus's `rpm-camera-support.cfg` patch adds its capture module to every part that has it. So you need **ModuleManager + RasterPropMonitor + Hullcam VDS + Telemachus**, plus one fix:

- **Install `ksp/GameData/TelemachusHullcamFix`** from this repo into KSP's `GameData`. Telemachus's patch runs in ModuleManager's early pass, before Hullcam VDS has added the RPM module to its cameras, so on its own it only catches RPM's two camera parts. This patch reapplies it in the `:FINAL` pass. To check it worked, search `GameData/ModuleManager.ConfigCache` for `RasterPropMonitorCamera`: the Hullcam parts (`hc_navcam`, `aerocam`, …) should have it.
- **Feeds that look backwards:** Telemachus aims its snapshot along the part's own axes and ignores the camera transform Hullcam's RPM patch names, so the "new" Hullcam parts that look along the part's −Z axis (**DC_RoverCam / NavCam, DC_smallCam, DC_smallCam_Wide, DC_TurretCam, DC_aerocam2 and its 180 variant**) stream what's *behind* them. `TelemachusHullcamFix/telemachus-hullcam-direction.cfg` turns those views around (restart KSP after installing). It also changes how RasterPropMonitor's in-cockpit screens show those cameras; delete the file to undo.
- A few Hullcam parts never get the RPM module (`mumech_hullcam`, `DC_munCam`, and the docking-port cams), so Telemachus can't stream them.

- Each camera appears as `RPMCamera-<prefix><ID>`, e.g. `RPMCamera-ExtCam1`; the switcher shows it as `ExtCam1`.
- Give every camera a different **Camera ID** (right-click the part, **ID +** / **ID −**), preferably in the VAB/SPH. Cameras with the same ID get the same name, so only one of them shows up. Telemachus remembers the name when the part loads, so an ID changed in flight takes effect after a scene change or reload.
- Only cameras on the **active vessel** are listed. A camera answers 503 until it has rendered once; the monitor shows ACQUIRING… until then.

## Live video with JRTI (recommended for Hullcam cameras)

Telemachus's camera snapshots are fixed at 300×300, about one frame a second, and only cover KSP's active craft. The [**Just Read The Instructions**](https://github.com/RELMYMathieu/JustReadTheInstructions) mod (JRTI, MIT licence) streams Hullcam VDS cameras as live MJPEG video instead. Defaults are 1280×720 at up to 30 FPS. It streams cameras on **every loaded craft**, through Hullcam's own camera, so feeds face the way Hullcam does. Mission Control uses it as a second camera source:

1. Install JRTI (CKAN: `JustReadTheInstructions`, or SpaceDock / GitHub). It needs HullcamVDS-Continued.
2. In flight, open JRTI's settings with **Ctrl+Alt+F8** and turn on **auto-stream new cameras**, or open cameras one by one with **Ctrl+Alt+F7**. Max FPS, resolution and JPEG quality are set there too; each camera costs about as much GPU as the game's own view.
3. In Mission Control, **LINK → JRTI**. The host defaults to the Telemachus host and the port to `8080`. Until you change its checkbox, JRTI turns itself on whenever it answers (checked when the page opens and each time Telemachus connects).

Every camera monitor then lists JRTI cameras first, with a ZOOM (field of view) control and FULL / PREVIEW stream size. Monitors you haven't pointed anywhere yet switch to the first JRTI camera by themselves. Telemachus cameras stay in the list.

The list only shows cameras on the craft you follow (the craft menu in the top bar, or KSP's active craft). JRTI names each camera `<craft name>.<camera name>`, such as `Acapello kerbalism.NavCam`, and the monitor keeps the ones that start with your craft's name. Telemachus cameras are only listed while you follow the active craft, because Telemachus only captures that one. Until the craft's name is known, every camera is listed.

How it connects:
- Video loads straight from JRTI in an `<img>` tag, from any device.
- JRTI only lets pages served from `localhost` read its camera list or change zoom. From other devices, `npm run dev` / `npm run preview` relay those calls (`/__jrti/...`, see `server/http/jrtiRelay.ts`).
- With the packaged build served by Telemachus, other devices can't read the list, so use the dev or preview server for that.
- JRTI answers anyone who can reach port 8080. Keep it on your own network, and turn on its control key if others shouldn't change camera settings.

