// Packages the built web UI as a drop-in KSP GameData bundle, so players need neither Node nor npm.
//
//   npm run package   →   release/TelemachusMissionControl-<version>.zip
//
// Unzip into the KSP folder. Telemachus's own web server then serves the UI at
//   http://<ksp-host>:8085/telemachus/mission-control/index.html
// (Telemachus serves any file under GameData/Telemachus/Plugins/PluginData/Telemachus/ at /telemachus/...).
// The bundle also carries the Hullcam VDS fix patch.

import { createHash } from "node:crypto";
import { deflateRawSync } from "node:zlib";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const dist = join(root, "dist");
const releaseDir = join(root, "release");
const name = `TelemachusMissionControl-${pkg.version}`;
const UI_PATH = "GameData/Telemachus/Plugins/PluginData/Telemachus/mission-control";
const FIX_PATH = "GameData/TelemachusHullcamFix";

if (!existsSync(join(dist, "index.html"))) {
  console.error("dist/index.html not found: run `npm run build` first (or use `npm run package`).");
  process.exit(1);
}

/** Every file under `dir`, as paths relative to it with forward slashes. */
function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full).map((p) => `${entry}/${p}`));
    else out.push(entry);
  }
  return out;
}

const INSTALL = `TELEMACHUS // MISSION CONTROL  v${pkg.version}
=============================================

Requires: Telemachus Reborn (and ModuleManager for the optional Hullcam fix).
No Node.js, npm or web server needed: Telemachus serves the page itself.

INSTALL
  1. Close KSP.
  2. Copy the GameData folder from this zip into your KSP folder, merging with the
     GameData that is already there, e.g.
       C:\\Program Files (x86)\\Steam\\steamapps\\common\\Kerbal Space Program\\
  3. Start KSP and load a flight.
  4. Open in any browser:
       http://localhost:8085/telemachus/mission-control/index.html
     From another computer or a tablet, use the KSP computer's address instead of
     localhost (e.g. http://192.168.1.20:8085/telemachus/mission-control/index.html).
     Bookmark it. The page must be opened with "index.html" at the end.

WHAT GOES WHERE
  ${UI_PATH}/
      the web UI
  ${FIX_PATH}/
      optional ModuleManager patch so Hullcam VDS cameras (with RasterPropMonitor
      installed) appear in Telemachus's camera list. Delete it if you don't use Hullcam.

UPDATE / UNINSTALL
  Delete the mission-control folder (and TelemachusHullcamFix), then copy the new ones.
  Telemachus updates may replace its Plugins folder: copy mission-control back after one.
`;

// ---------- collect files ----------
const files = []; // [zipPath, Buffer]
for (const f of walk(dist)) files.push([`${name}/${UI_PATH}/${f}`, readFileSync(join(dist, f))]);
const fixDir = join(root, "ksp", "GameData", "TelemachusHullcamFix");
if (existsSync(fixDir)) for (const f of walk(fixDir)) files.push([`${name}/${FIX_PATH}/${f}`, readFileSync(join(fixDir, f))]);
files.push([`${name}/INSTALL.txt`, Buffer.from(INSTALL.replace(/\n/g, "\r\n"), "utf8")]);

// ---------- minimal zip writer (deflate, no dependencies) ----------
const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function dosTime(d) {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

const now = dosTime(new Date());
const chunks = [];
const central = [];
let offset = 0;
for (const [path, data] of files) {
  const nameBuf = Buffer.from(path, "utf8");
  const deflated = deflateRawSync(data, { level: 9 });
  const useDeflate = deflated.length < data.length;
  const body = useDeflate ? deflated : data;
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4); // version needed
  local.writeUInt16LE(0x0800, 6); // UTF-8 names
  local.writeUInt16LE(useDeflate ? 8 : 0, 8);
  local.writeUInt16LE(now.time, 10);
  local.writeUInt16LE(now.date, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28);
  chunks.push(local, nameBuf, body);

  const cd = Buffer.alloc(46);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE(20, 4); // version made by
  cd.writeUInt16LE(20, 6);
  cd.writeUInt16LE(0x0800, 8);
  cd.writeUInt16LE(useDeflate ? 8 : 0, 10);
  cd.writeUInt16LE(now.time, 12);
  cd.writeUInt16LE(now.date, 14);
  cd.writeUInt32LE(crc, 16);
  cd.writeUInt32LE(body.length, 20);
  cd.writeUInt32LE(data.length, 24);
  cd.writeUInt16LE(nameBuf.length, 28);
  cd.writeUInt32LE(offset, 42);
  central.push(cd, nameBuf);
  offset += local.length + nameBuf.length + body.length;
}
const cdBuf = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(cdBuf.length, 12);
end.writeUInt32LE(offset, 16);

rmSync(releaseDir, { recursive: true, force: true });
mkdirSync(releaseDir, { recursive: true });
const zipPath = join(releaseDir, `${name}.zip`);
const zip = Buffer.concat([...chunks, cdBuf, end]);
writeFileSync(zipPath, zip);

// Unzipped copy too, for copying straight into GameData without extracting.
for (const [path, data] of files) {
  const out = join(releaseDir, ...path.split("/"));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, data);
}

const sha = createHash("sha256").update(zip).digest("hex");
console.log(`\n${relative(root, zipPath).split(sep).join("/")}  (${(zip.length / 1024).toFixed(0)} KB, ${files.length} files)`);
console.log(`sha256 ${sha}`);
console.log(`unzipped: release/${name}/`);
console.log(`\nOpen after installing: http://localhost:8085/telemachus/mission-control/index.html\n`);
