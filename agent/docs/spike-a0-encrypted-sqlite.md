# Spike A0: encrypted SQLite in the Electron agent

Date: 2026-12-19. Design: `/home/user/docs/specs/2026-12-19-local-only-design.md` (ruling 1).
Scope: Task A0 only. No production wiring. The dependency is NOT in `agent/package.json`.

## Verdict

| Question | Verdict | One line |
|---|---|---|
| 1. Works in Node here (Linux, Node 22.23.5) | **PASS** | Real run: encrypt, wrong key fails, no plaintext on disk, WAL works, speed cost about 10%. |
| 2. Prebuilt Electron 45 win32-x64 binary exists | **PARTIAL** | A win32-x64 binary ships inside the npm package and it is Node-API, so it does not depend on Electron's ABI. Never loaded on Windows or in Electron. |
| 3. Key handling with safeStorage | **PASS (code), DPAPI unverified** | API names confirmed in the Electron 45 types. Helper and 9 tests done with an injected fake. Real DPAPI not run. |

Overall: **PASS for the approach, with a short Windows check still owed** (list at the end). Recommendation: keep ruling 1 (`better-sqlite3-multiple-ciphers`). Start A1 against it, but a person should run the Windows check before A1 is merged to anything that ships.

## 1. Works in Node here: evidence

Script: `agent/spikes/a0/spike.mjs` (run: `cd agent/spikes/a0 && npm i --ignore-scripts && node spike.mjs`). Package `better-sqlite3-multiple-ciphers@13.2.0`, cipher reported by the library: `chacha20` (default; SQLCipher-compatible mode is available with `PRAGMA cipher='sqlcipher'`, not needed for a new database).

- Key set as a raw 32-byte key: `PRAGMA key="x'<64 hex>'"` right after open.
- Create table, insert 100 rows, read back: OK. Reopen with the right key: OK.
- Reopen with a WRONG random key: fails, `SQLITE_NOTADB file is not a database`.
- Reopen with NO key: fails, same error.
- Raw file bytes: first 16 bytes are random, not `SQLite format 3`. The inserted string `ACME-SECRET-LEDGER-NAME` is not in the file. The table name `ledger` is not in the file either (schema is encrypted too).
- WAL: `journal_mode` returns `wal`. A write left un-checkpointed in the `-wal` file (4152 bytes) contains no plaintext. A second read-only connection with the key reads rows while the writer is open.
- Speed, 100k rows in one transaction (3 runs, this container, rough):

| Mode | Insert time | Rows per second | Full scan (count, sum) | File size |
|---|---|---|---|---|
| plain, WAL | 101-108 ms | 0.93-0.99 M | 3-4 ms | 4208 KB |
| keyed, WAL | 92-117 ms | 0.86-1.09 M | 3-4 ms | 4248 KB |
| plain, DELETE journal | 79-93 ms | 1.07-1.27 M | 3-4 ms | 4208 KB |
| keyed, DELETE journal | 90-100 ms | 1.00-1.11 M | 3-4 ms | 4248 KB |

Run to run noise is bigger than the cost of the cipher. Encryption adds roughly 0-15% on insert, nothing visible on this scan, 1% on file size. Far above what a Tally sync needs. Different CPU on the user's PC will change the absolute numbers.

## 2. Binaries for Electron 45 on win32-x64: evidence

- GitHub release assets could not be read: the API call to `repos/m4heshd/better-sqlite3-multiple-ciphers/releases` returned 403 ("GitHub access to this repository is not enabled for this session"). That is the session being bound to its own repos, not a proxy block on npm. The npm registry is reachable, and it is the better source anyway because `npm install` uses it.
- Version 13.2.0 (latest, `engines.node >= 22`, depends only on `node-addon-api`) has NO install script (no `prebuild-install`, no `node-gyp` step on install). The tarball itself contains `prebuilds/`:
  `win32-x64.node` (2.46 MB), `win32-arm64.node`, `darwin-x64`, `darwin-arm64`, `linux-x64`, `linux-arm64`, `linuxmusl-x64`, `linuxmusl-arm64`. Nothing is downloaded at install time, so a download proxy cannot block it.
- `lib/win32-x64.js` loads `../prebuilds/win32-x64.node`. `lib/binding.js` loads `build/Release` if present, else the prebuild for the platform and arch.
- The win32-x64 file is a Windows PE (`MZ`). It exports `napi_register_module_v1` and `node_api_module_get_api_version_v1` and has no `node_register_module_v*` symbol. `binding.gyp` defines `NAPI_VERSION=10`. So it is a **Node-API** addon: one binary for all Node and Electron versions that support Node-API 10 (Node 22.14+ and 24+). The "ABI" number (Electron 45 = 150 in `node-abi`) does not matter for it. Electron 45 bundles a Node newer than 24, so Node-API 10 is available (inferred from the version table, not run).
- Per-ABI binaries: none exist and none are needed. There is no `electron-v150-win32-x64` file. That is expected for this package.
- Alternatives checked in the same way: see section 4.

What this does NOT prove: that the `.node` file loads inside Electron 45 on a real Windows PC, that it passes SmartScreen/antivirus (unsigned native file inside the installer), or that electron-builder packs it correctly. See the manual checks.

Packaging notes for A1 (from reading, not run):
- electron-builder runs a native rebuild by default and would try `node-gyp` from source (needs Visual Studio Build Tools). Set `npmRebuild: false` in `electron-builder.yml` for this package, since the prebuilt file is used.
- A `.node` file must not stay inside the asar. electron-builder normally unpacks `.node` files automatically; add `asarUnpack: node_modules/better-sqlite3-multiple-ciphers/prebuilds/**` to be explicit.
- `build-main.mjs` (esbuild) must keep `better-sqlite3-multiple-ciphers` external, like `electron` and `saxes`. The package must be a runtime `dependency`, not a devDependency.
- Only the win32-x64 file is needed. The other platforms' files (about 18 MB) can be excluded from the installer with a `files` filter.

## 3. Key handling

Electron 45 types (`agent/node_modules/electron/electron.d.ts`, `interface SafeStorage`): `isEncryptionAvailable(): boolean` (line 12945), `encryptString(plainText: string): Buffer`, `decryptString(encrypted: Buffer): string` (both marked deprecated in favour of `encryptStringAsync` / `decryptStringAsync`, but still present and still decrypt-compatible). On Windows it uses DPAPI, so the wrapped file can only be unwrapped by the same Windows user on the same PC.

Built (pure, injected, no electron import): `agent/src/main/dbkey.ts`, tests `agent/test/dbkey.test.ts` (9 tests, written first and seen failing).
- `loadOrCreateDbKey({storage, path, randomBytes?})`: first run makes 32 random bytes, wraps the hex with safeStorage, writes it atomically (temp file, then rename). Later runs unwrap it.
- Refuses when `isEncryptionAvailable()` is false. No plain text fallback, nothing written.
- A key file that cannot be unwrapped or is not 64 hex is an error and is never overwritten (a new key would silently orphan the database). Error text never contains the key.
- `keyPragma(hex)` builds `key="x'<hex>'"` only for 64 hex chars (no injection).
- Uses the existing `SafeStorageLike` from `src/cloud/tokens.ts`. That file is cloud code slated for removal in A4: move the interface into `dbkey.ts` then.

Design consequence to accept: the key is tied to the Windows user. If the user profile is reset, or the disk is moved to another PC or user, the database cannot be opened. That is why the backup in A5 must be encrypted with the user's own passphrase, not with this key.

## 4. Alternatives

| Option | Verdict | Evidence |
|---|---|---|
| (i) `@journeyapps/sqlcipher` 6.0.0 | Worse. Fallback only. | `scripts.install = node-gyp rebuild`, and the tarball has no `prebuilds/` or `.node` files. It compiles from source on install and for Electron, so it needs Visual Studio Build Tools and an Electron rebuild on the build PC. |
| Other prebuilt SQLCipher binding | None found worth using | `@signalapp/better-sqlite3` is deprecated on npm and builds with `node-gyp rebuild`. `sqlite3` (prebuild-install, napi 3/6) has no encryption. |
| (ii) `node:sqlite` + field encryption | Possible but weaker and more work | Exists in Node 22.23.5 here (`DatabaseSync`), still prints an ExperimentalWarning, and is what `store.ts` uses for the sync ledger today (D29). No file encryption: schema, row counts, dates and unencrypted columns stay visible; every searched or summed column would have to be plain, so encrypting fields defeats SQL KPIs. Not suitable for a financial database. |
| (iii) Plain SQLite + BitLocker requirement | Last resort | Needs the owner's PC to have BitLocker (Windows Home often does not; "Device encryption" differs). Protects only a powered-off disk, not another user or malware while logged in. Owner decides. |

## 5. Recommendation for ruling 1

Keep ruling 1: SQLite with encryption through `better-sqlite3-multiple-ciphers`, key from `safeStorage`. Reasons: it works here, ships a Node-API Windows binary (no compile on the user's or build PC, no ABI rebuild), same API as `better-sqlite3`, cost is small.

Do not drop the fallback yet. If the Windows check below fails, go to (i) only if a build PC with Visual Studio Build Tools is acceptable, else (iii) with the owner's decision.

## Honest limits

- Electron cannot run in this container. Everything about Electron 45 on Windows comes from reading the package files, the Electron type file and `node-abi`. Nothing was loaded in Electron or on Windows.
- The key helper is tested against a fake safeStorage. Real DPAPI behaviour is not tested.
- Speed numbers are from a Linux container, not the target PC.
- Wrong key detection is "file is not a database" (same error as a damaged file), so the UI cannot tell them apart. Plan one message for both.

## Manual checks for a person on a Windows PC (about 15 minutes)

Use a throwaway folder. Needs Node 22+ and a scratch copy of the repo. Nothing here touches Tally.

1. Node-level check on Windows:
   ```powershell
   cd agent\spikes\a0
   npm i --ignore-scripts
   node spike.mjs
   ```
   Expect: wrong key and no key fail with `SQLITE_NOTADB`, "plaintext ... found" lines say `false`, speed table prints.
2. Electron check (the real question). In the same folder:
   ```powershell
   npm i --no-save electron@45.8.2
   ```
   Make `electron-check.cjs`:
   ```js
   const { app, safeStorage } = require("electron");
   app.whenReady().then(() => {
     console.log("versions", process.versions.electron, process.versions.node, process.versions.modules, process.versions.napi);
     console.log("encryption available", safeStorage.isEncryptionAvailable(), "backend", process.platform);
     const Database = require("better-sqlite3-multiple-ciphers");
     const db = new Database(require("path").join(app.getPath("temp"), "a0-electron.db"));
     const key = require("crypto").randomBytes(32).toString("hex");
     const wrapped = safeStorage.encryptString(key);
     console.log("wrapped is not plain", !wrapped.includes(key));
     db.pragma(`key="x'${safeStorage.decryptString(wrapped)}'"`);
     db.exec("create table if not exists t(x text)"); db.prepare("insert into t values (?)").run("hello");
     console.log("row", db.prepare("select x from t").get(), "napi", process.versions.napi);
     app.quit();
   });
   ```
   Run `npx electron electron-check.cjs`. Expect: `encryption available true`, `wrapped is not plain true`, a row `hello`, `napi` 10 or higher. If the `require` throws "not a valid Win32 application" or "module version mismatch", the verdict for question 2 becomes FAIL.
3. Packaged check: after A1 adds the dependency, `cd agent && npm run package`, then run `release\win-unpacked\TallySync Agent.exe` and check the file `resources\app.asar.unpacked\node_modules\better-sqlite3-multiple-ciphers\prebuilds\win32-x64.node` exists (or the `.node` is otherwise outside the asar). Confirm the app opens its database with no console error.
4. Antivirus / SmartScreen: install the unsigned installer on a PC with Windows Defender on. Note any quarantine of `win32-x64.node`.
5. Key survives restart and is user-bound: run the app twice and confirm the same database opens. Then try opening `userData\...\db.key` bytes with another Windows user (expected: cannot decrypt).
