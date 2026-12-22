// Pure helpers for publishing a release: pack a folder into a deterministic .tar.gz, hash it and sign it.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

/** Must stay identical to `signedText` in agent/src/main/components/install.ts (a test checks it). */
export function signedText(item, platform) {
  return `tallysync-release-v1\n${item.component}\n${item.version}\n${platform}\n${item.sha256}\n${item.size}`;
}

export function listFiles(dir, base = "") {
  const out = [];
  for (const n of readdirSync(join(dir, base)).sort()) {
    const rel = base === "" ? n : `${base}/${n}`;
    const st = statSync(join(dir, rel));
    if (st.isDirectory()) out.push(...listFiles(dir, rel));
    else if (st.isFile()) out.push(rel);
    else throw new Error(`Not a plain file or folder: ${rel}`);
  }
  return out;
}

function header(name, size) {
  const h = Buffer.alloc(512);
  let prefix = "";
  let base = name;
  if (Buffer.byteLength(name) > 100) {
    const i = name.lastIndexOf("/", 155);
    if (i < 1 || Buffer.byteLength(name) - i - 1 > 100) throw new Error(`Path too long: ${name}`);
    prefix = name.slice(0, i);
    base = name.slice(i + 1);
  }
  h.write(base, 0);
  h.write("0000644\0", 100);
  h.write("0000000\0", 108);
  h.write("0000000\0", 116);
  h.write(size.toString(8).padStart(11, "0") + "\0", 124);
  h.write("00000000000\0", 136);
  h.write("        ", 148);
  h.write("0", 156);
  h.write("ustar\0" + "00", 257);
  h.write(prefix, 345);
  let sum = 0;
  for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return h;
}

export function packDir(dir) {
  const files = listFiles(dir);
  if (files.length === 0) throw new Error("The folder is empty.");
  const parts = [];
  for (const rel of files) {
    const data = readFileSync(join(dir, rel));
    parts.push(header(rel, data.length), data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  parts.push(Buffer.alloc(1024));
  // mtime is zero and names are sorted, so the same folder always gives the same bytes.
  return { bytes: gzipSync(Buffer.concat(parts), { level: 9, mtime: 0 }), files: files.length };
}

export function describePackage(bytes, { component, version, platform, privateKeyPem }) {
  const item = { component, version, sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length };
  const signature = sign(null, Buffer.from(signedText(item, platform)), createPrivateKey(privateKeyPem)).toString("base64");
  return { ...item, signature };
}

export function newKeyPair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    privateKeyPem: privateKey.export({ format: "pem", type: "pkcs8" }),
    publicKeyBase64: publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64"),
  };
}

export function publicOf(privateKeyPem) {
  return createPublicKey(createPrivateKey(privateKeyPem)).export({ format: "der", type: "spki" }).subarray(-32).toString("base64");
}

/** "name=value" pairs, e.g. `agent_api=>=3`. Values for provides are numbers. */
export function parsePairs(list, numeric) {
  const out = {};
  for (const p of list) {
    const i = p.indexOf("=");
    if (i < 1) throw new Error(`Expected name=value, got "${p}"`);
    const k = p.slice(0, i);
    const v = p.slice(i + 1);
    if (!/^[a-z][a-z0-9_]{0,31}$/.test(k)) throw new Error(`Bad capability name "${k}"`);
    if (numeric) {
      if (!/^\d+$/.test(v)) throw new Error(`"${k}" must be a whole number`);
      out[k] = Number(v);
    } else {
      if (!/^(>=|<=|>|<|=)\d+$/.test(v)) throw new Error(`"${k}" must look like >=3`);
      out[k] = v;
    }
  }
  return out;
}

/** layer.json, written by the agent's and the website's build. */
export function readLayer(text) {
  const l = JSON.parse(text);
  if (typeof l.component !== "string" || typeof l.version !== "string") throw new Error("layer.json is not valid.");
  return {
    component: l.component,
    version: l.version,
    requires: parsePairs(Object.entries(l.requires ?? {}).map(([k, x]) => `${k}=${x}`), false),
    provides: parsePairs(Object.entries(l.provides ?? {}).map(([k, x]) => `${k}=${x}`), true),
  };
}
