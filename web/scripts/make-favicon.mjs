// Makes the favicon from web/src/app/icon.svg (the one source):
//   web/src/app/favicon.ico            16, 32 and 48 px PNGs in one .ico (PNG entries are valid since Windows Vista)
//   agent/src/main/web/favicon.ts      the same SVG and .ico for the agent's own pages (PIN sign-in, "starting"),
//                                      which are drawn before the website runs.
//   agent/src/main/tray-icon.ts        16, 24 and 32 px PNGs for the tray (100, 150 and 200 % display scale).
//   agent/assets/icon.ico              16 to 256 px: the app's .exe, both installers, shortcuts and the taskbar.
// Run from web/: node scripts/make-favicon.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const svgPath = path.join(web, "src/app/icon.svg");
const icoPath = path.join(web, "src/app/favicon.ico");
const agentPath = path.join(web, "../agent/src/main/web/favicon.ts");
const trayPath = path.join(web, "../agent/src/main/tray-icon.ts");
const appIcoPath = path.join(web, "../agent/assets/icon.ico");
const SIZES = [16, 32, 48];
// electron-builder refuses an app icon without a 256 px image.
const APP_SIZES = [16, 24, 32, 48, 64, 128, 256];
const TRAY = [[1, 16], [1.5, 24], [2, 32]];

const svg = fs.readFileSync(svgPath);
// Drawn larger than needed, then scaled down: crisper edges at 16 px.
const draw = (s) => sharp(svg, { density: (72 * s * 4) / 32 }).resize(s, s).png().toBuffer();
const pngs = await Promise.all(SIZES.map(draw));
const tray = await Promise.all(TRAY.map(([, s]) => draw(s)));
/** PNG entries in one .ico (valid since Windows Vista). A size of 256 is written as 0, as the format asks. */
function packIco(sizes, images) {
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  sizes.forEach((s, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(s % 256, e);
    head.writeUInt8(s % 256, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(images[i].length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += images[i].length;
  });
  return Buffer.concat([head, ...images]);
}
const ico = packIco(SIZES, pngs);
fs.mkdirSync(path.dirname(appIcoPath), { recursive: true });
fs.writeFileSync(appIcoPath, packIco(APP_SIZES, await Promise.all(APP_SIZES.map(draw))));
fs.writeFileSync(icoPath, ico);
fs.writeFileSync(
  agentPath,
  `// Made by web/scripts/make-favicon.mjs from web/src/app/icon.svg. Do not edit: change the SVG and run the script.\n` +
    `export const FAVICON_SVG = ${JSON.stringify(svg.toString("utf8").trim())};\n` +
    `export const FAVICON_ICO_BASE64 = "${ico.toString("base64")}";\n`,
);
fs.writeFileSync(
  trayPath,
  `// Made by web/scripts/make-favicon.mjs from web/src/app/icon.svg (the favicon). Do not edit: change the SVG and run the script.\n` +
    `// Embedded so it ships inside the bundle. scale is the display scale factor each image is for.\n` +
    `export const TRAY_ICONS: ReadonlyArray<{ scale: number; size: number; dataUrl: string }> = [\n` +
    TRAY.map(([scale, size], i) => `  { scale: ${scale}, size: ${size}, dataUrl: "data:image/png;base64,${tray[i].toString("base64")}" },\n`).join("") +
    `];\n`,
);
console.log(`favicon.ico ${ico.length} bytes, agent copy and tray icons written`);
