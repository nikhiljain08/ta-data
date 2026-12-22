#!/usr/bin/env node
// Build the Windows installer and publish it to the public downloads repo, from your own machine.
// Used while GitHub Actions is blocked (D34, D45). Run from a Windows machine, from agent/:
//
//   npm run publish:local                    build, then publish
//   npm run publish:local -- --no-publish    build only
//
// Options: --version 0.1.N   (default: version in package.json)
//          --unsigned        build without a code-signing certificate (manual update mode: the agent tells the user to download)
//          --no-publish      build only
//          --any-branch      skip the "clean tree, up to date main" check
// Settings: copy scripts/release.env.example to scripts/.env.release (git ignored), or use env vars.
import { execFileSync, execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DOWNLOADS_REPO, INSTALLER_NAME, checkSigning, downloadUrl, isNewerThan, parseEnvFile, parseVersion, selectReleaseFiles, signingEnv, buildEnvFor,
} from "./publish-lib.mjs";
import { shippedConfig, SMALL_INSTALLER_NAME } from "./installer-lib.mjs";

const AGENT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const die = (msg) => { console.error(`\n${msg}`); process.exit(1); };

const envFile = join(AGENT, "scripts", ".env.release");
if (existsSync(envFile)) {
  for (const [k, v] of Object.entries(parseEnvFile(readFileSync(envFile, "utf8")))) process.env[k] ??= v;
}

// --unsigned removes the signing variables from every build step, so the bundle is baked as manual update mode (D48).
const buildEnv = () => buildEnvFor(process.env, flag("--unsigned"));
const sh = (cmd, env = {}) => {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { cwd: AGENT, stdio: "inherit", env: { ...buildEnv(), ...env } });
};
const out = (bin, a) => execFileSync(bin, a, { cwd: AGENT, encoding: "utf8" }).trim();
const gh = (a) => execFileSync("gh", a, { cwd: AGENT, stdio: "inherit" });

function checkSource() {
  if (flag("--any-branch")) return;
  sh("git fetch -q origin main");
  if (out("git", ["status", "--porcelain"])) die("You have uncommitted changes. Commit or stash them first.");
  if (out("git", ["branch", "--show-current"]) !== "main") die("Not on main. Run: git checkout main && git pull (or pass --any-branch).");
  if (out("git", ["rev-parse", "HEAD"]) !== out("git", ["rev-parse", "origin/main"])) die("Not on the latest main. Run: git pull");
}

const filesIn = (dir) =>
  readdirSync(dir, { withFileTypes: true, recursive: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath ?? e.path, e.name));

function latestPublished() {
  const tag = out("gh", ["release", "list", "-R", DOWNLOADS_REPO, "--limit", "1", "--json", "tagName", "-q", ".[0].tagName"]);
  return tag ? parseVersion(tag) : null;
}

let version;
try {
  version = parseVersion(option("--version") ?? JSON.parse(readFileSync(join(AGENT, "package.json"), "utf8")).version);
} catch (e) { die(e.message); }

const publish = !flag("--no-publish");
const signing = checkSigning(process.env, flag("--unsigned"));
if (!signing.ok) die(signing.error);
if (signing.warning) console.warn(`\nWARNING: ${signing.warning}`);

if (process.platform !== "win32") die("Run this on a Windows machine (the installer is built and signed there).");
checkSource();

if (publish) {
  process.env.GH_TOKEN ||= process.env.DOWNLOADS_TOKEN ?? "";
  if (!process.env.GH_TOKEN) die("Missing GH_TOKEN (or DOWNLOADS_TOKEN) in the environment or scripts/.env.release.");
  const latest = latestPublished();
  if (!isNewerThan(version, latest)) die(`${version} is not newer than the published ${latest}. Not publishing. Pass --version 0.1.N with a higher N.`);
}

console.log(`Agent version ${version}`);
const dir = join("release", `v${version}`); // fresh folder, so old installers are never published
sh("npm run build", { TALLYSYNC_BUILD_VERSION: version });
sh(`npx electron-builder --win --publish never -c.extraMetadata.version=${version} -c.directories.output=${dir}`, signingEnv(buildEnv()));

const hasKeys = (await shippedConfig()).keys.length > 0;
let files;
// The small installer goes into every release, so that its link always works. It needs the public signing key (D81).
if (hasKeys) sh(`node scripts/build-installer.mjs --out "${join(dir, SMALL_INSTALLER_NAME)}"`);
else console.warn("\nWARNING: no public signing key in SHIPPED_KEYS, so the small installer was not built.");
try { files = selectReleaseFiles(filesIn(join(AGENT, dir)), hasKeys); } catch (e) { die(e.message); }
console.log(`\nBuilt:\n${files.join("\n")}`);
if (!publish) { console.log("\n--no-publish: nothing uploaded."); process.exit(0); }

try { gh(["release", "create", `v${version}`, ...files, "-R", DOWNLOADS_REPO, "--title", version, "--notes", "", "--latest"]); }
catch { gh(["release", "upload", `v${version}`, ...files, "-R", DOWNLOADS_REPO, "--clobber"]); }
if (hasKeys) console.log(`\nNow tell the release service, or the small installer keeps installing the version before:\n  node release-service/scripts/publish.mjs publish --installer agent/${dir.replaceAll("\\", "/")}/${INSTALLER_NAME} --version ${version}`);
console.log(`\nPublished ${version}.\nDownload URL (never changes): ${downloadUrl(INSTALLER_NAME)}`);
