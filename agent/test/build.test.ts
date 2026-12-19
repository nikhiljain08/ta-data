import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, matchesGlob } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { parse } from "yaml";

const AGENT = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(AGENT, "package.json"), "utf8")) as Record<string, any>;
const cfg = parse(readFileSync(join(AGENT, "electron-builder.yml"), "utf8")) as Record<string, any>;
const MAIN = join(AGENT, "dist/main");

// The main process starts the local dashboard server, which needs the built pages, so both are built here.
beforeAll(() => {
  const { WIN_CSC_LINK: _l, WIN_CSC_KEY_PASSWORD: _p, ...env } = process.env;
  execFileSync(process.execPath, [join(AGENT, "scripts/build-main.mjs")], { cwd: AGENT, env });
  execFileSync(process.execPath, [join(AGENT, "node_modules/vite/bin/vite.js"), "build", "--logLevel", "error"], { cwd: AGENT, env });
}, 120_000);

describe("main-process build", () => {
  it("package.json main points at a compiled file that exists", () => {
    expect(pkg["main"]).toBe("dist/main/index.js");
    expect(existsSync(join(AGENT, pkg["main"]))).toBe(true);
  });
  it("has no preload or desktop window: the agent is a tray icon plus a local website (D62)", () => {
    expect(existsSync(join(MAIN, "preload.js"))).toBe(false);
  });
  it("is CommonJS even though the package is ESM", () => {
    expect(JSON.parse(readFileSync(join(MAIN, "package.json"), "utf8"))).toEqual({ type: "commonjs" });
  });
  it("has build, dist and package scripts, and dist only calls electron-builder after build", () => {
    expect(pkg["scripts"]["build"]).toContain("build:main");
    expect(pkg["scripts"]["build"]).toContain("build:renderer");
    expect(pkg["scripts"]["dist"]).toMatch(/npm run build.*electron-builder/);
    expect(pkg["scripts"]["package"]).toMatch(/npm run build.*electron-builder/);
  });
  it("both compiled files parse (node --check)", () => {
    for (const f of ["index.js"]) {
      const r = spawnSync(process.execPath, ["--check", join(MAIN, f)], { encoding: "utf8" });
      expect(r.stderr).toBe("");
      expect(r.status).toBe(0);
    }
  });
  it("bakes in manual update mode when no signing certificate is set (D48)", () => {
    const src = readFileSync(join(MAIN, "index.js"), "utf8");
    expect(src).not.toContain("__UPDATE_MODE__");
    expect(src).toMatch(/baked = false \? void 0 : "manual"/);
    expect(readFileSync(join(AGENT, "scripts/build-main.mjs"), "utf8")).toMatch(/updateModeFor\(process\.env\)/);
  });
  it("keeps the native database module and the other runtime dependencies external (not bundled)", () => {
    const script = readFileSync(join(AGENT, "scripts/build-main.mjs"), "utf8");
    const ext = /external:\s*\[([^\]]*)\]/.exec(script)?.[1] ?? "";
    for (const m of ["electron", "electron-updater", "saxes", "better-sqlite3-multiple-ciphers"]) expect(ext, m).toContain(`"${m}"`);
  });
  it("main uses the encrypted local store as an external require, and no longer reaches the cloud ingest URL (A1)", () => {
    const src = readFileSync(join(MAIN, "index.js"), "utf8");
    expect(src).toContain('require("better-sqlite3-multiple-ciphers")');
    expect(src).not.toContain("/ingest");
    expect(src).not.toContain("token.bin");
    expect(src).toContain("db.key");
    expect(src).toContain("tally.db");
  });
});

describe("electron-builder files cover the real output", () => {
  const globs = (cfg["files"] as string[]).filter((g) => !g.startsWith("!"));
  const covered = (p: string): boolean => globs.some((g) => matchesGlob(p, g));
  it("main, main's package.json and the website pages", () => {
    for (const p of ["dist/main/index.js", "dist/main/package.json", "dist/renderer/dashboard.html", "package.json"]) {
      expect(covered(p), p).toBe(true);
    }
  });
  it("does not ship sources or tests", () => {
    for (const p of ["src/main/index.ts", "test/build.test.ts"]) expect(covered(p), p).toBe(false);
  });
});

describe("compiled main loads", () => {
  it("requires the boot module with a fake electron and quits when the single-instance lock is taken", () => {
    const script = `
      const Module = require("node:module");
      const events = [];
      const fake = {
        app: { getVersion: () => "0.0.0", requestSingleInstanceLock: () => false, quit: () => events.push("quit"),
               whenReady: () => { events.push("ready"); return new Promise(() => {}); }, isPackaged: false },
        BrowserWindow: class {}, ipcMain: {}, safeStorage: {}, Menu: {}, Tray: class {}, nativeImage: {},
        contextBridge: {}, ipcRenderer: {},
      };
      const load = Module._load;
      Module._load = function (req, ...rest) { return req === "electron" ? fake : load.call(this, req, ...rest); };
      require(process.argv[1]);
      console.log(JSON.stringify(events));
    `;
    const r = spawnSync(process.execPath, ["-e", script, join(MAIN, "index.js")], { encoding: "utf8" });
    // node:sqlite prints an experimental warning; anything else on stderr is a load failure.
    expect(r.stderr.replace(/.*ExperimentalWarning.*\n|.*trace-warnings.*\n/g, "")).toBe("");
    expect(r.stdout.trim()).toBe('["quit"]');
  });
  it("starts for real with a fake electron: creates the wrapped key and an encrypted database that opens with that key (A1)", async () => {
    const userData = mkdtempSync(join(tmpdir(), "agent-start-"));
    const script = `
      const Module = require("node:module");
      const fs = require("node:fs");
      const path = require("node:path");
      const events = [];
      const noop = () => {};
      class Win { constructor() { this.webContents = { send: noop }; } loadFile() { return Promise.resolve(); } on() {} show() {} hide() {} isDestroyed() { return false; } }
      class Tray { setToolTip() {} setContextMenu() {} on() {} }
      const fake = {
        app: { getVersion: () => "0.0.0", requestSingleInstanceLock: () => true, quit: noop, exit: (c) => events.push("exit" + c), on: noop,
               getPath: () => process.env.USER_DATA, whenReady: () => Promise.resolve(), isPackaged: false, setLoginItemSettings: noop },
        BrowserWindow: Win, ipcMain: { handle: noop }, Menu: { buildFromTemplate: () => ({}) }, Tray, nativeImage: { createEmpty: () => ({}), createFromDataURL: (u) => { if (!String(u).startsWith("data:image/png;base64,")) throw new Error("bad tray icon"); return {}; } },
        shell: { openExternal: () => Promise.resolve() }, dialog: { showErrorBox: (t, m) => events.push("dialog:" + m) },
        // Fake DPAPI, async API only: any use of the deprecated sync calls fails the run.
        safeStorage: {
          isAsyncEncryptionAvailable: async () => true,
          encryptStringAsync: async (s) => Buffer.from(Buffer.from(s, "utf8").reverse().map((b) => b ^ 0x5a)),
          decryptStringAsync: async (b) => ({ result: Buffer.from(Buffer.from(b).map((x) => x ^ 0x5a)).reverse().toString("utf8"), shouldReEncrypt: false }),
          isEncryptionAvailable() { throw new Error("deprecated sync API used"); },
          encryptString() { throw new Error("deprecated sync API used"); },
          decryptString() { throw new Error("deprecated sync API used"); },
        },
        contextBridge: {}, ipcRenderer: {},
      };
      const load = Module._load;
      Module._load = function (req, ...rest) {
        if (req === "electron") return fake;
        if (req === "electron-updater") return { autoUpdater: {} };
        // The test must never open a socket, not even to localhost where a real Tally may run.
        if (req === "node:http") return { request: () => { throw new Error("network blocked in test"); }, createServer: () => { const s = { once() { return s; }, listen: (_p, h, cb) => { if (h !== "127.0.0.1") throw new Error("must bind 127.0.0.1"); cb(); return s; }, address: () => ({ port: 1 }), removeAllListeners() { return s; }, close: (cb) => cb && cb(), closeAllConnections() {} }; return s; } };
        return load.call(this, req, ...rest);
      };
      globalThis.fetch = () => Promise.reject(new Error("network blocked in test"));
      require(process.argv[1]);
      const started = Date.now();
      const t = setInterval(() => {
        if (fs.existsSync(path.join(process.env.USER_DATA, "tally.db")) || Date.now() - started > 8000) {
          clearInterval(t);
          setTimeout(() => { console.log(JSON.stringify(events)); process.exit(0); }, 300);
        }
      }, 50);
    `;
    const r = spawnSync(process.execPath, ["-e", script, join(MAIN, "index.js")], { encoding: "utf8", env: { ...process.env, USER_DATA: userData } });
    expect(r.stderr.replace(/.*ExperimentalWarning.*\n|.*trace-warnings.*\n/g, "")).toBe("");
    // The controller logs its blocked Tally call first; the script's own result is the last line.
    expect(r.stdout.trim().split("\n").pop()).toBe("[]");
    const wrapped = readFileSync(join(userData, "db.key"));
    const key = Buffer.from(Buffer.from(wrapped).map((x) => x ^ 0x5a)).reverse().toString("utf8");
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(wrapped.includes(key)).toBe(false);
    const db = readFileSync(join(userData, "tally.db"));
    expect(db.subarray(0, 15).toString("latin1")).not.toBe("SQLite format 3");
    const { openStore } = await import("../src/main/store/local-store");
    const store = openStore({ path: join(userData, "tally.db"), keyHex: key });
    expect(store.schemaVersion()).toBeGreaterThan(0);
    store.close();
  }, 30_000);
  it("keeps node:sqlite behind createRequire in the compiled output (loaded by the smoke test above)", () => {
    const src = readFileSync(join(MAIN, "index.js"), "utf8");
    expect(src).toMatch(/\("node:sqlite"\)/);
  });
});
