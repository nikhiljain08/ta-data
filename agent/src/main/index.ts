import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from "electron";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import electronUpdater from "electron-updater";
import { DEFAULTS } from "../config/defaults";
import { realClock } from "../sched/clock";
import { Governor } from "../sched/governor";
import { SyncStore } from "../sync/store";
import { TallyClient } from "../tally/client";
import { applyRestore, BackupError, createBackup, prepareRestore } from "./backup";
import { boot } from "./boot";
import { Controller } from "./controller";
import { loadOrCreateDbKey, storeDbKey } from "./dbkey";
import { registerIpc, secureWebPreferences } from "./ipc";
import { openReader } from "./query";
import { openStore } from "./store/local-store";
import { createTray } from "./tray";
import { fetchLatestVersion } from "./release-check";
import { getUpdateMode, MANUAL_DOWNLOAD_URL } from "./update-info";
import { startUpdater } from "./updater";

const VERSION = app.getVersion();

async function start(): Promise<void> {
  const dir = app.getPath("userData");
  mkdirSync(dir, { recursive: true });
  // Never replaces an existing key or database: if either cannot be opened we stop and tell the user (D52).
  const keyHex = await loadOrCreateDbKey({ storage: safeStorage, path: join(dir, "db.key") });
  const dbPath = join(dir, "tally.db");
  const local = openStore({ path: dbPath, keyHex });
  // The window reads through its own read-only connection (opened after the writer has migrated the file).
  const reader = openReader({ path: dbPath, keyHex });
  local.pruneSyncRuns();
  const pruneTimer = setInterval(() => void local.pruneSyncRuns(), 6 * 60 * 60 * 1000);
  const selectionPath = join(dir, "companies.json");
  const governor = new Governor(DEFAULTS, realClock);
  const controller = new Controller({
    tally: new TallyClient({ host: "127.0.0.1", port: 9000, timeoutMs: DEFAULTS.tallyTimeoutMs }),
    governor,
    store: new SyncStore(join(dir, "sync.db")),
    cfg: DEFAULTS,
    clock: realClock,
    // Batches go to the encrypted local store.
    sink: async (b) => void local.writeBatch(b),
    onCompanies: (cs) => cs.forEach((c) => local.upsertCompany(c)),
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

  let win: BrowserWindow | null = null;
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
    canRestart: () => controller.canRestart(),
  });
  registerIpc(
    ipcMain,
    controller,
    (ch, payload) => {
      if (win !== null && !win.isDestroyed()) win.webContents.send(ch, payload);
    },
    { version: VERSION, getState: () => updater.getState(), onState: (fn) => updater.onState(fn), checkNow: () => updater.checkNow(), installNow: () => updater.installNow(), mode: updateMode, openDownload: () => void shell.openExternal(MANUAL_DOWNLOAD_URL).catch(() => {}) },
    reader,
    {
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
        const sure = await dialog.showMessageBox({ type: "warning", buttons: ["Replace my data", "Cancel"], defaultId: 1, cancelId: 1, message: "Replace the data on this computer with the backup?", detail: "The current data is kept beside it as a .pre-restore file. The agent restarts." });
        if (sure.response !== 0) return { ok: false, error: "Cancelled." };
        controller.stop();
        clearInterval(pruneTimer);
        reader.close();
        local.close();
        try {
          await applyRestore({ prepared, dbPath, keyPath: join(dir, "db.key"), storeKey: (k) => storeDbKey({ storage: safeStorage, path: join(dir, "db.key"), keyHex: k }) });
        } catch {
          dialog.showErrorBox("TallySync Agent", "The restore failed and your previous data was put back. The agent will restart.");
        }
        app.relaunch();
        app.exit(0);
        return { ok: true, message: "Restarting." };
      },
    },
  );
  const showWindow = (): void => {
    if (win === null || win.isDestroyed()) {
      win = new BrowserWindow({
        width: 900,
        height: 640,
        show: true,
        webPreferences: secureWebPreferences(join(import.meta.dirname, "preload.js")),
      });
      void win.loadFile(join(import.meta.dirname, "../renderer/index.html")).catch(() => {});
      win.on("close", (e) => {
        // Closing the window keeps syncing in the tray.
        e.preventDefault();
        win?.hide();
      });
    } else {
      win.show();
    }
  };
  createTray(controller, showWindow, () => {
    controller.stop();
    clearInterval(pruneTimer);
    reader.close();
    local.close();
    app.exit(0);
  });
  showWindow();
  controller.start();
  app.on("second-instance", showWindow);
  if (app.isPackaged) {
    // The startup entry is the only thing written outside the app folder (per-user Run key).
    app.setLoginItemSettings({ openAtLogin: true });
  }
}

// The lock is taken before the app is ready, so a second copy quits without loading anything.
function fail(e: unknown): void {
  // Our own messages only: the key and the data never appear in them.
  dialog.showErrorBox("TallySync Agent", e instanceof Error ? e.message : "The agent could not start.");
  app.exit(1);
}

boot({ app, os, pid: process.pid, start: () => void app.whenReady().then(start).catch(fail) });
