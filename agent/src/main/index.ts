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
import { boot } from "./boot";
import { Controller } from "./controller";
import { loadOrCreateDbKey } from "./dbkey";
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
  const selectionPath = join(dir, "companies.json");
  const governor = new Governor(DEFAULTS, realClock);
  const controller = new Controller({
    tally: new TallyClient({ host: "127.0.0.1", port: 9000, timeoutMs: DEFAULTS.tallyTimeoutMs }),
    governor,
    store: new SyncStore(join(dir, "sync.db")),
    cfg: DEFAULTS,
    clock: realClock,
    // Batches go to the encrypted local store. The cloud path (pairing, heartbeat, uploader) is unused until A4 removes it.
    sink: async (b) => void local.writeBatch(b),
    onCompanies: (cs) => cs.forEach((c) => local.upsertCompany(c)),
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
