import { app, BrowserWindow, ipcMain, safeStorage, shell } from "electron";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import electronUpdater from "electron-updater";
import { Heartbeat } from "../cloud/heartbeat";
import { pair } from "../cloud/pairing";
import { SafeStorageTokenStore } from "../cloud/tokens";
import { Uploader } from "../cloud/uploader";
import { DEFAULTS } from "../config/defaults";
import { realClock } from "../sched/clock";
import { Governor } from "../sched/governor";
import { SyncStore } from "../sync/store";
import { TallyClient } from "../tally/client";
import { boot } from "./boot";
import { Controller } from "./controller";
import { registerIpc, secureWebPreferences } from "./ipc";
import { createTray } from "./tray";
import { fetchLatestVersion } from "./release-check";
import { getUpdateMode, MANUAL_DOWNLOAD_URL } from "./update-info";
import { startUpdater } from "./updater";

// Set by the installer config (Task 10). Never a Tally address: Tally is always 127.0.0.1.
const CLOUD_URL = process.env["TALLYSYNC_CLOUD_URL"] ?? "";
const VERSION = app.getVersion();

function start(): void {
  const dir = app.getPath("userData");
  mkdirSync(dir, { recursive: true });
  const tokens = new SafeStorageTokenStore(safeStorage, join(dir, "token.bin"));
  const selectionPath = join(dir, "companies.json");
  const governor = new Governor(DEFAULTS, realClock);
  const controller = new Controller({
    tally: new TallyClient({ host: "127.0.0.1", port: 9000, timeoutMs: DEFAULTS.tallyTimeoutMs }),
    governor,
    store: new SyncStore(join(dir, "sync.db")),
    cfg: DEFAULTS,
    clock: realClock,
    tokens,
    pair: async (code) => void (await pair(CLOUD_URL, code, os.hostname(), { store: tokens })),
    heartbeat: new Heartbeat({ baseUrl: CLOUD_URL, token: () => tokens.get() ?? "", version: VERSION }),
    makeUploader: (mode) => new Uploader({ baseUrl: CLOUD_URL, token: () => tokens.get() ?? "", clock: realClock, cfg: DEFAULTS, mode }),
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
boot({ app, os, pid: process.pid, start: () => void app.whenReady().then(start) });
