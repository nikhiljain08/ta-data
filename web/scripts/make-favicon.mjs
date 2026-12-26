// Makes the favicon from web/src/app/icon.svg (the one source):
//   web/src/app/favicon.ico            16, 32 and 48 px PNGs in one .ico (PNG entries are valid since Windows Vista)
//   agent/src/main/web/favicon.ts      the same SVG and .ico for the agent's own pages (PIN sign-in, "starting"),
//                                      which are drawn before the website runs.
// Run from web/: node scripts/make-favicon.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const svgPath = path.join(web, "src/app/icon.svg");
const icoPath = path.join(web, "src/app/favicon.ico");
const agentPath = path.join(web, "../agent/src/main/web/favicon.ts");
const SIZES = [16, 32, 48];

const svg = fs.readFileSync(svgPath);
// Drawn larger than needed, then scaled down: crisper edges at 16 px.
const pngs = await Promise.all(SIZES.map((s) => sharp(svg, { density: (72 * s * 4) / 32 }).resize(s, s).png().toBuffer()));
const head = Buffer.alloc(6 + 16 * SIZES.length);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(SIZES.length, 4);
let offset = head.length;
SIZES.forEach((s, i) => {
  const e = 6 + 16 * i;
  head.writeUInt8(s, e);
  head.writeUInt8(s, e + 1);
  head.writeUInt16LE(1, e + 4);
  head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(pngs[i].length, e + 8);
  head.writeUInt32LE(offset, e + 12);
  offset += pngs[i].length;
});
const ico = Buffer.concat([head, ...pngs]);
fs.writeFileSync(icoPath, ico);
fs.writeFileSync(
  agentPath,
  `// Made by web/scripts/make-favicon.mjs from web/src/app/icon.svg. Do not edit: change the SVG and run the script.\n` +
    `export const FAVICON_SVG = ${JSON.stringify(svg.toString("utf8").trim())};\n` +
    `export const FAVICON_ICO_BASE64 = "${ico.toString("base64")}";\n`,
);
console.log(`favicon.ico ${ico.length} bytes, agent copy written`);
