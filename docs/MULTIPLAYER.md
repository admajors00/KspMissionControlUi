# Multiplayer and remote play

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

## Running KSP on another machine

In `GameData/Telemachus/Plugins/PluginData/Telemachus/config.xml`:

- Leave `IPADDRESS` at its default (any interface), or set it to the LAN IP.
- Open TCP port `8085` in the firewall.
- (Optional) Set `ALLOWED_ORIGINS` to this app's origin, e.g. `http://192.168.1.20:5173`. That lets the camera *list* load cross-origin. It's only needed when you serve `dist/` from something other than `npm run dev` / `npm run preview`, which relay the list for you.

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

