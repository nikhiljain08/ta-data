// Runs on Windows in CI (.github/workflows/installer.yml): the real small installer, the real app and real Electron, with a release service of its own.
// Do not run it on a computer that uses TallySync: it installs and removes the app and adds a test certificate.
import { execFileSync, spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:https";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { appIdentity } from "../../scripts/installer-lib.mjs";
import { describePackage, newKeyPair, packDir } from "../../../release-service/scripts/publish-lib.mjs";

if (process.platform !== "win32" || process.env.CI !== "true") throw new Error("Only for the Windows CI machine.");
const AGENT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const shots = join(AGENT, "release", "shots");
mkdirSync(shots, { recursive: true });
const id = appIdentity();
const data = join(process.env.APPDATA, id.dataFolder);
const root = mkdtempSync(join(tmpdir(), "ts-e2e-"));
const reg = (key, name) => {
  try { return /REG_SZ\s+(.*)/.exec(execFileSync("reg", ["query", key, "/v", name], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))?.[1].trim() ?? null; } catch { return null; }
};
const installDir = () => reg(`HKCU\\Software\\${id.appGuid}`, "InstallLocation");
const running = () => execFileSync("tasklist", ["/FI", `IMAGENAME eq ${id.appExe}`], { encoding: "utf8" }).includes(id.appExe.slice(0, 15));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = () => JSON.parse(readFileSync(join(data, "components/state.json"), "utf8"));
let failed = 0;
const check = (what, ok, more = "") => { console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : ` ${more}`}`); if (!ok) failed++; };

const cert = join(root, "cert.pem"), key = join(root, "key.pem");
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "2", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"], { stdio: "ignore" });
execFileSync("certutil", ["-addstore", "-f", "Root", cert], { stdio: "ignore" });

const keys = newKeyPair();
const setup = readFileSync(join(AGENT, "release/TallySyncAgentSetup.exe"));
const files = { "/runtime-0.exe": setup };
let plan = [], slow = false;
const asked = [];
const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (q, s) => {
  asked.push(q.url);
  if (q.url === "/check") {
    let body = "";
    q.on("data", (c) => { body += c; });
    q.on("end", () => {
      const have = JSON.parse(body).installed;
      s.end(JSON.stringify({ ok: true, plan: plan.filter((p) => have[p.component] !== p.version), heldBack: [] }));
    });
    return;
  }
  const f = files[q.url];
  if (!f) return void s.writeHead(404).end();
  s.writeHead(200, { "Content-Length": f.length });
  if (!slow) return void s.end(f);
  s.write(f.subarray(0, Math.round(f.length * 0.4))); // and then nothing, so that the window can be looked at
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `https://localhost:${server.address().port}`;

const item = (component, version, bytes, path, extra = {}) => {
  files[path] = bytes;
  return { ...describePackage(bytes, { component, version, platform: "win-x64", privateKeyPem: keys.privateKeyPem }), url: base + path, keyId: "e2e", provides: {}, requires: {}, notes: "", ...extra };
};
const runtime = item("runtime", id.version, setup, `/runtime-${id.version}.exe`);
const layer = join(root, "agent");
cpSync(join(AGENT, "dist/agent-layer"), layer, { recursive: true });
const code = readFileSync(join(layer, "index.js"), "utf8");
writeFileSync(join(layer, "index.js"), code.replace(`"${id.version}"`, '"9.0.1"'));
if (code === readFileSync(join(layer, "index.js"), "utf8")) throw new Error("the agent's version was not found in index.js");
const agent = item("agent", "9.0.1", packDir(layer).bytes, "/agent.tgz", { provides: { agent_api: 1 } });
const web = item("web", "9.0.0", packDir(join(AGENT, "dist/web-app")).bytes, "/web.tgz", { requires: { agent_api: ">=1" } });

const cfg = join(root, "config.json"), exe = join(root, "TallySyncSetup.exe");
writeFileSync(cfg, JSON.stringify({ endpoint: `${base}/check`, runtimeUrl: `${base}/runtime-{version}.exe`, keys: [{ id: "e2e", key: keys.publicKeyBase64 }] }));
execFileSync(process.execPath, [join(AGENT, "scripts/build-installer.mjs"), "--config", cfg, "--out", exe], { stdio: "inherit" });
// The installed app is the unchanged release build; it gets the test service from its environment.
const env = { ...process.env, TALLYSYNC_UPDATE_ENDPOINT: `${base}/check`, TALLYSYNC_TRUST_KEYS: JSON.stringify([{ id: "e2e", key: keys.publicKeyBase64 }]), NODE_EXTRA_CA_CERTS: cert };

const install = (name) => new Promise((done) => {
  const log = join(root, `${name}.log`);
  const started = Date.now();
  spawn(exe, ["/S", `/LOG=${log}`], { env, stdio: "ignore" }).on("exit", (code) => {
    const text = existsSync(log) ? readFileSync(log, "utf8") : "";
    console.log(`--- ${name}: exit ${code} after ${Math.round((Date.now() - started) / 1000)} s\n${text}`);
    done({ code, text, seconds: (Date.now() - started) / 1000 });
  });
});
const picture = (name) => execFileSync("powershell", ["-NoProfile", "-Command", `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; [System.Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${join(shots, name)}')`]);

try {
  plan = [{ ...runtime, sha256: "0".repeat(64) }];
  let r = await install("changed answer");
  check("a changed answer is refused", r.code === 1 && /not signed/.test(r.text));
  check("nothing was downloaded or installed", installDir() === null && !asked.some((u) => u.startsWith("/runtime")));

  plan = [runtime];
  files[`/runtime-${id.version}.exe`] = Buffer.concat([setup.subarray(0, -1), Buffer.from([setup.at(-1) ^ 1])]);
  r = await install("changed file");
  check("a changed file is refused", r.code === 1 && /not the expected file/.test(r.text) && installDir() === null);
  files[`/runtime-${id.version}.exe`] = setup;

  slow = true;
  const w = spawn(exe, [], { env, stdio: "ignore" });
  await sleep(6000);
  picture("downloading.png");
  w.kill();
  slow = false;
  plan = [];
  const w2 = spawn(exe, [], { env, stdio: "ignore" });
  await sleep(4000);
  picture("problem.png");
  w2.kill();

  plan = [runtime, agent, web];
  r = await install("first installation");
  check("the installer ends well", r.code === 0 && /Done/.test(r.text));
  check("the app is installed for this user", installDir() !== null && existsSync(join(installDir(), id.appExe)), String(installDir()));
  check("the app said that it is ready", !existsSync(join(data, "first-setup.txt")));
  check("the newest website and agent are in use, trial over", existsSync(join(data, "components/state.json")) && state().current.web === "9.0.0" && state().current.agent === "9.0.1" && state().trial === undefined && state().rejected === undefined, existsSync(join(data, "components/state.json")) ? JSON.stringify(state()) : "no state file");
  check("the app runs", running());
  const page = await fetch("http://127.0.0.1:47650/").then((x) => x.status, (e) => String(e));
  check("the website answers", page === 200 || page === 401, String(page));
  check("no installer files are left behind, not even from the window that was killed", !execFileSync("cmd", ["/c", "dir", "/b", tmpdir()], { encoding: "utf8" }).includes("TallySyncSetup-"));

  asked.length = 0;
  r = await install("second run");
  check("the open app answers the installer at once", r.seconds < 60, `${r.seconds} s`);
  check("a second run downloads nothing and works", r.code === 0 && !asked.some((u) => u.startsWith("/runtime")), asked.join(" "));

  execFileSync("taskkill", ["/F", "/T", "/IM", id.appExe], { stdio: "ignore" });
  await sleep(2000);
  const dir = installDir();
  execFileSync(join(dir, `Uninstall ${id.appExe}`), ["/S", `_?=${dir}`]);
  check("uninstall removes the app and keeps the data", !existsSync(join(dir, id.appExe)) && existsSync(join(data, "tally.db")));
} finally {
  server.closeAllConnections();
  server.close();
  try { rmSync(root, { recursive: true, force: true }); } catch { /* the machine is thrown away */ }
}
console.log(failed === 0 ? "all good" : `${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
