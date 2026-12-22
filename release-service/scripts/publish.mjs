#!/usr/bin/env node
// Developer-machine tool. Nothing secret lives in this file: keys and URLs come from the environment.
//   keygen  --out <file.pem>                       make a signing key (keep it offline); prints the public key to put in the agent config
//   publish --dir <built layer folder> [--component web --version 1.2.0 when it has no layer.json] [--channel stable] [--platform win-x64]
//           [--requires agent_api=>=3]... [--provides agent_api=3]... [--notes "text"] [--dry-run]
//   publish --installer <TallySyncAgentSetup.exe> --version 0.1.2          the runtime layer; the file itself is on GitHub (D81)
//   yank    --component web --version 1.2.0 [--channel stable] [--platform win-x64] [--undo]
// Environment: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, RELEASE_SIGNING_KEY (path to the pem), RELEASE_KEY_ID, RELEASES_BUCKET (default releases)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { describePackage, newKeyPair, packDir, parsePairs, publicOf, readLayer } from "./publish-lib.mjs";

const AGENT = new URL("../../agent/package.json", import.meta.url);
const RUNTIME_API = JSON.parse(readFileSync(AGENT, "utf8")).layers.runtimeApi;
const installerUrl = (version) => `https://github.com/nikhiljain08/tallysync-downloads/releases/download/v${version}/TallySyncAgentSetup.exe`;
const NAME = /^[a-z][a-z0-9_-]{1,31}$/;
const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const need = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`Set ${k} in the environment.`);
  return v;
};

async function rest(path, init) {
  const url = need("SUPABASE_URL").replace(/\/$/, "");
  const key = need("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${url}${path}`, { ...init, headers: { apikey: key, authorization: `Bearer ${key}`, ...(init.headers ?? {}) } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${init.method} ${path} failed (${res.status}): ${text.slice(0, 300)}`);
  return text === "" ? null : JSON.parse(text);
}

async function main() {
  const [cmd, ...rest_] = process.argv.slice(2);
  const { values: v } = parseArgs({
    args: rest_,
    options: {
      out: { type: "string" }, component: { type: "string" }, version: { type: "string" }, dir: { type: "string" }, installer: { type: "string" },
      channel: { type: "string", default: "stable" }, platform: { type: "string", default: "win-x64" },
      requires: { type: "string", multiple: true, default: [] }, provides: { type: "string", multiple: true, default: [] },
      notes: { type: "string", default: "" }, "dry-run": { type: "boolean", default: false }, undo: { type: "boolean", default: false },
    },
  });
  if (cmd === "keygen") {
    if (!v.out) throw new Error("Give --out <file.pem>.");
    if (existsSync(v.out)) throw new Error("That file already exists; it is not overwritten.");
    const k = newKeyPair();
    writeFileSync(v.out, k.privateKeyPem, { mode: 0o600 });
    console.log(`Private key written to ${v.out}. Keep it offline and never commit it.`);
    console.log(`Public key (add it to SHIPPED_KEYS in agent/src/config/update-config.ts with an id of your choice):\n${k.publicKeyBase64}`);
    return;
  }
  if (cmd !== "publish" && cmd !== "yank") throw new Error("Use keygen, publish or yank.");
  // A built layer says what it is; the command line only has to say so for a folder without layer.json.
  const about = cmd === "publish" && v.dir && existsSync(join(v.dir, "layer.json")) ? readLayer(readFileSync(join(v.dir, "layer.json"), "utf8")) : null;
  if (about !== null) {
    if ((v.component && v.component !== about.component) || (v.version && v.version !== about.version)) throw new Error(`The folder holds ${about.component} ${about.version}.`);
    v.component = about.component;
    v.version = about.version;
  }
  if (cmd === "publish" && v.installer) {
    if (v.dir || (v.component && v.component !== "runtime")) throw new Error("--installer publishes the runtime and takes no --dir or --component.");
    v.component = "runtime";
  }
  if (!v.component || !NAME.test(v.component) || !v.version || !VERSION.test(v.version) || !NAME.test(v.channel) || !NAME.test(v.platform)) throw new Error("Check --component, --version, --channel and --platform.");
  if (cmd === "yank") {
    const n = await rest("/rest/v1/rpc/release_yank", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ p_component: v.component, p_version: v.version, p_channel: v.channel, p_platform: v.platform, p_yanked: !v.undo }) });
    console.log(n === 0 ? "No such release." : v.undo ? "Release is available again." : "Release withdrawn: new checks will no longer offer it.");
    return;
  }
  if (!v.dir && !v.installer) throw new Error("Give --dir <folder to publish> or --installer <file>.");
  const privateKeyPem = readFileSync(need("RELEASE_SIGNING_KEY"), "utf8");
  const keyId = need("RELEASE_KEY_ID");
  const bucket = process.env.RELEASES_BUCKET || "releases";
  const requires = { ...about?.requires, ...parsePairs(v.requires, false) };
  const provides = { ...about?.provides, ...parsePairs(v.provides, true) };
  if (v.installer) provides.runtime_api ??= RUNTIME_API;
  const { bytes, files } = v.installer ? { bytes: readFileSync(v.installer), files: 1 } : packDir(v.dir);
  const info = describePackage(bytes, { component: v.component, version: v.version, platform: v.platform, privateKeyPem });
  // The installer is too big for the storage plan. The small installer finds it on GitHub by its version; this path is only a label.
  const storagePath = v.installer ? `external/${v.platform}/runtime-${v.version}.exe` : `${v.component}/${v.platform}/${v.component}-${v.version}.tgz`;
  console.log(`${v.component} ${v.version} (${v.channel}, ${v.platform}): ${files} files, ${info.size} bytes, sha256 ${info.sha256.slice(0, 12)}…, signed by ${keyId} (public key ${publicOf(privateKeyPem).slice(0, 8)}…)`);
  if (v["dry-run"]) return console.log("Dry run: nothing uploaded.");
  if (v.installer) {
    // A row without the file would make every new installation fail.
    const there = await fetch(installerUrl(v.version), { method: "HEAD" });
    if (!there.ok || Number(there.headers.get("content-length")) !== info.size) throw new Error(`Not the same file at ${installerUrl(v.version)}. Upload it first (agent: npm run publish:local).`);
  } else await rest(`/storage/v1/object/${bucket}/${storagePath}`, { method: "POST", headers: { "content-type": "application/octet-stream", "x-upsert": "false" }, body: bytes });
  await rest("/rest/v1/rpc/release_publish", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ p_component: v.component, p_version: v.version, p_channel: v.channel, p_platform: v.platform, p_storage_path: storagePath, p_size: info.size, p_sha256: info.sha256, p_signature: info.signature, p_key_id: keyId, p_requires: requires, p_provides: provides, p_notes: v.notes }),
  });
  console.log("Published.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
