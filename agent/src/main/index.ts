import { app, dialog, safeStorage, shell } from "electron";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import electronUpdater from "electron-updater";
import { DEFAULTS } from "../config/defaults";
import { realClock } from "../sched/clock";
import { Governor } from "../sched/governor";
import { SyncStore } from "../sync/store";
import { TallyClient } from "../tally/client";
import { ActivityLog } from "./activity";
import { createAgentApi, type BackupLike } from "./agent-api";
import { applyRestore, BackupError, createBackup, prepareRestore } from "./backup";
import { boot } from "./boot";
import { FirstSetup } from "./first-setup";
import { Controller } from "./controller";
import { loadOrCreateDbKey, storeDbKey } from "./dbkey";
import { openReader } from "./query";
import { openStore } from "./store/local-store";
import { createTray } from "./tray";
import { startNextApp } from "./web/next-app";
import { WebRunner } from "./web/web-runner";
import { PinStore } from "./web/pin";
import { RemoteStore } from "./web/remote";
import { createImportApi } from "../import/api";
import { importClient } from "../import/client";
import { openRunLog } from "../import/runlog";
import { startWebServer, type WebServer } from "./web/server";
import { ComponentChecker, defaultFetch } from "./components/check";
import { usablePlan } from "./components/compat";
import { Layers } from "./components/layers";
import { AGENT_API, AGENT_VERSION, launcherInfo } from "./layer-info";
import { applyPlan, ComponentStore } from "./components/install";
import { loadTrustedKeys, loadUpdateConfig } from "../config/update-config";
import { fetchLatestVersion } from "./release-check";
import { getUpdateMode, MANUAL_DOWNLOAD_URL, parseVersion } from "./update-info";
import { startUpdater } from "./updater";

// The installed app. The agent code can be newer: it is its own layer (D67).
const VERSION = app.getVersion();
const store = new ComponentStore(join(app.getPath("userData"), "components"));

/** The website that came with the installer. */
function shippedWeb(): { version: string; dir: string } {
  const dir = app.isPackaged ? join(process.resourcesPath, "web-app") : join(launcherInfo()?.shippedDir ?? import.meta.dirname, "../web-app");
  try {
    return { dir, version: parseVersion((JSON.parse(readFileSync(join(dir, "layer.json"), "utf8")) as { version: string }).version) };
  } catch {
    return { dir, version: "0.0.0" };
  }
}

async function start(): Promise<void> {
  const dir = app.getPath("userData");
  mkdirSync(dir, { recursive: true });
  // Never replaces an existing key or database: if either cannot be opened we stop and tell the user (D52).
  const keyHex = await loadOrCreateDbKey({ storage: safeStorage, path: join(dir, "db.key") });
  const dbPath = join(dir, "tally.db");
  const local = openStore({ path: dbPath, keyHex });
  // The website reads through its own read-only connection (opened after the writer has migrated the file).
  const reader = openReader({ path: dbPath, keyHex });
  local.pruneSyncRuns();
  const pruneTimer = setInterval(() => void local.pruneSyncRuns(), 6 * 60 * 60 * 1000);
  const selectionPath = join(dir, "companies.json");
  const firstRun = !existsSync(selectionPath);
  let setup = new FirstSetup(dir);
  const activity = new ActivityLog();
  const governor = new Governor(DEFAULTS, realClock);
  const controller = new Controller({
    tally: new TallyClient({ host: "127.0.0.1", port: 9000, timeoutMs: DEFAULTS.tallyTimeoutMs, onRequest: (i) => activity.push(i) }),
    governor,
    store: new SyncStore(join(dir, "sync.db")),
    cfg: DEFAULTS,
    clock: realClock,
    // Batches go to the encrypted local store.
    sink: async (b) => void local.writeBatch(b),
    balances: { groups: (g) => local.ledgerGroups(g), groupsOf: (g, n) => local.groupsOf(g, n), apply: (g, d) => local.applyBalances(g, d), stockSynced: (g) => local.stockSynced(g) },
    stockHistory: { needed: (g) => local.hasStockItems(g), have: (g) => local.stockValueDates(g), save: (g, d, s) => local.saveStockValue(g, d, s) },
    deletions: { touches: (g, v) => local.voucherTouches(g, v), missing: (g, l) => local.missingVouchers(g, l), remove: (g, v) => local.removeVouchers(g, v) },
    onCompanies: (cs) => cs.forEach((c) => local.upsertCompany(c)),
    onSkipped: (guid, entity, keys) => local.recordSkipped(guid, entity, keys),
    onChecked: (guid, entity) => local.recordChecked(guid, entity),
    onFailure: (guid, entity, message) => local.recordFailure(guid, entity, message),
    selection: {
      load: () => {
        try {
          return JSON.parse(readFileSync(selectionPath, "utf8")) as string[];
        } catch {
          return null;
        }
      },
      save: (g) => writeFileSync(selectionPath, JSON.stringify(g)),
    },
  });
  // Excel import shares the governor, so sync and import never talk to Tally at the same time.
  const importTally = importClient(9000);
  const importer = createImportApi({
    tally: { post: (xml) => governor.run(() => importTally.post(xml), "steady") },
    log: openRunLog(join(dir, "import-run.jsonl")),
    blocked: () => (controller.state === "paused" ? "Sync is paused. Press Resume, then import." : null),
  });


  const updateMode = getUpdateMode();
  const updater = startUpdater({
    mode: updateMode,
    currentVersion: VERSION,
    fetchLatest: () => fetchLatestVersion(),
    updater: electronUpdater.autoUpdater,
    packaged: app.isPackaged,
    setTimer: (fn, ms) => {
      const t = setInterval(fn, ms);
      return { stop: () => clearInterval(t) };
    },
    log: (l) => console.log(l),
    canRestart: () => controller.canRestart() && !importer.busy(),
  });

  let configText: string | null = null;
  try {
    configText = readFileSync(join(dir, "config.json"), "utf8");
  } catch {
    configText = null;
  }
  const updateCfg = loadUpdateConfig(configText, process.env);
  const trustKeys = loadTrustedKeys(configText, process.env);
  const bearer = randomBytes(24).toString("hex");
  const proxySecret = randomBytes(24).toString("hex");
  let web: WebServer | null = null;
  const runner = new WebRunner(
    // The charts and lists are a separate Next.js app on a private port; it reads through this agent with a one-run token (D66).
    (c) => startNextApp({ dir: c.dir, execPath: process.execPath, agentUrl: () => `http://127.0.0.1:${web?.port ?? 0}`, token: bearer, secret: proxySecret }),
    (l) => console.error(l),
  );
  const closeAll = async (): Promise<void> => {
    controller.stop();
    checker.stop();
    clearInterval(pruneTimer);
    runner.stop();
    await web?.close();
    reader.close();
    local.close();
  };
  const layers = new Layers({
    store, web: runner, agentVersion: AGENT_VERSION, shippedWeb: shippedWeb(), dataDir: dir,
    canRestart: () => controller.canRestart() && !importer.busy(),
    restart: async () => {
      await closeAll();
      app.relaunch();
      app.exit(0);
    },
  });
  // Without a trusted key no download could be accepted, so nothing is offered. A dev run does not call the release service unless asked to.
  const installed = (): { runtime: string; agent: string; web: string | null } => ({ runtime: VERSION, agent: AGENT_VERSION, web: runner.version() });
  const checker = new ComponentChecker({
    config: { ...updateCfg.config, enabled: updateCfg.config.enabled && trustKeys.length > 0 && (app.isPackaged || process.env.TALLYSYNC_UPDATE_DEV === "1") },
    installed,
    usable: (plan) => usablePlan(plan, { installed: installed(), runtimeApi: launcherInfo()?.runtimeApi ?? 0, agentApi: AGENT_API, rejected: (id, v) => store.isRejected(id, v) }),
    setTimer: (fn, ms) => {
      const t = setInterval(fn, ms);
      return { stop: () => clearInterval(t) };
    },
    log: (l) => console.log(l),
    apply: async (plan, progress) => {
      const show = (step: string): void => (progress(step), setup.step(step));
      const applied = await applyPlan(plan, { store, platform: updateCfg.config.platform, keys: trustKeys, doFetch: defaultFetch, timeoutMs: 300_000, keepVersions: 2, limits: { maxBytes: 1024 ** 3, maxFiles: 50_000 }, work: join(dir, "components-work"), progress: show, afterActivate: (done, before) => layers.afterActivate(done, before) });
      void layers.finish(applied);
      return applied;
    },
  });

  const backups: BackupLike = {
    backup: async (passphrase) => {
      const pick = await dialog.showSaveDialog({ title: "Back up TallySync data", defaultPath: join(app.getPath("documents"), `TallySync-backup-${new Date().toISOString().slice(0, 10)}.tsbak`), filters: [{ name: "TallySync backup", extensions: ["tsbak"] }] });
      if (pick.canceled || pick.filePath === undefined) return { ok: false, error: "Cancelled." };
      try {
        createBackup({ store: local, keyHex, passphrase, outPath: pick.filePath, workDir: dir });
        return { ok: true, message: "Backup saved. Keep the passphrase: without it the file cannot be opened." };
      } catch (e) {
        return { ok: false, error: e instanceof BackupError ? e.message : "The backup could not be saved." };
      }
    },
    restore: async (passphrase) => {
      const pick = await dialog.showOpenDialog({ title: "Restore TallySync data", properties: ["openFile"], filters: [{ name: "TallySync backup", extensions: ["tsbak"] }] });
      const inPath = pick.filePaths[0];
      if (pick.canceled || inPath === undefined) return { ok: false, error: "Cancelled." };
      let prepared;
      try {
        prepared = prepareRestore({ passphrase, inPath, dbPath });
      } catch (e) {
        return { ok: false, error: e instanceof BackupError ? e.message : "The backup could not be read." };
      }
      const sure = await dialog.showMessageBox({ type: "warning", buttons: ["Replace my data", "Cancel"], defaultId: 1, cancelId: 1, message: "Replace the data on this computer with the backup?", detail: "The current data is kept beside it as a .pre-restore file. The agent restarts; open the dashboard again from the tray icon." });
      if (sure.response !== 0) return { ok: false, error: "Cancelled." };
      await closeAll();
      try {
        await applyRestore({ prepared, dbPath, keyPath: join(dir, "db.key"), storeKey: (k) => storeDbKey({ storage: safeStorage, path: join(dir, "db.key"), keyHex: k }) });
      } catch {
        dialog.showErrorBox("TallySync Agent", "The restore failed and your previous data was put back. The agent will restart.");
      }
      app.relaunch();
      app.exit(0);
      return { ok: true, message: "Restarting." };
    },
  };
  const agent = createAgentApi(
    controller,
    { version: AGENT_VERSION, getState: () => updater.getState(), checkNow: () => { updater.checkNow(); void checker.checkNow(); }, installNow: () => updater.installNow(), mode: updateMode, components: () => checker.getState(), applyComponents: () => void checker.apply(), layers: installed, openDownload: () => void shell.openExternal(MANUAL_DOWNLOAD_URL).catch(() => {}) },
    backups,
    activity,
  );

  const openDashboard = (): void => {
    if (web === null) {
      dialog.showErrorBox("TallySync Agent", "The TallySync website could not start on this computer. Syncing still works. Restart TallySync to try again.");
      return;
    }
    const url = web.loginUrl();
    // Development runs (scripts/dev.mjs) also print the one-time link, for a browser that is not the default one.
    if (process.env["TALLYSYNC_DEV"] === "1") console.log(`dashboard link: ${url}`);
    void shell.openExternal(url).catch(() => {});
  };
  // Setup, sync control and the dashboard are one local website (D61, D62). If it cannot start, syncing carries on.
  try {
    const secret = await loadOrCreateDbKey({ storage: safeStorage, path: join(dir, "web.token") });
    web = await startWebServer({ queries: reader, agent, importer, secret, pin: new PinStore(join(dir, "web.pin")), remote: new RemoteStore(join(dir, "web.remote"), join(dir, "web.pin")), bearer, app: { port: () => runner.port(), secret: proxySecret } });
    // The tray and syncing do not wait for the pages. The update check does: it reports which website is running.
    void layers.start().then(async () => {
      if (setup.active) {
        if (await setup.run(checker)) return;
        openDashboard();
      }
      checker.start();
    });
  } catch (e) {
    console.error("website did not start:", e instanceof Error ? e.message : "unknown error");
    if (await layers.giveUp()) return;
    setup.done();
  }
  createTray(controller, openDashboard, () => void closeAll().finally(() => app.exit(0)));
  controller.start();
  // A second copy of the app only opens the website. The first run (nothing chosen yet) opens it for setup.
  app.on("second-instance", () => {
    if (setup.running) return;
    // The small installer was run while the app is open: it waits for an answer, and wants the newest version too.
    const again = new FirstSetup(dir);
    if (!again.active) return openDashboard();
    setup = again;
    void again.run(checker).then((restarts) => void (restarts || openDashboard()));
  });
  if (firstRun && !setup.active) openDashboard();
  if (app.isPackaged) {
    // The startup entry is the only thing written outside the app folder (per-user Run key).
    app.setLoginItemSettings({ openAtLogin: true });
  }
}

// The lock is taken before the app is ready, so a second copy quits without loading anything.
function fail(e: unknown): void {
  // A new agent that cannot even start is undone at once, without a question: the old one and its data come back.
  if (store.state().trial?.version === AGENT_VERSION) {
    store.failTrial();
    app.relaunch();
    app.exit(1);
    return;
  }
  new FirstSetup(app.getPath("userData")).done();
  // Our own messages only: the key and the data never appear in them.
  dialog.showErrorBox("TallySync Agent", e instanceof Error ? e.message : "The agent could not start.");
  app.exit(1);
}

boot({ app, os, pid: process.pid, start: () => void app.whenReady().then(start).catch(fail) });
