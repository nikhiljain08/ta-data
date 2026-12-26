// Runs the built agent under plain Node with a stand-in for Electron. Used by update-e2e.test.ts.
// Tally is never contacted: every request to its port fails. The release service is a function in this file.
const Module = require("node:module");
const http = require("node:http");
const fs = require("node:fs");
const events = [];
const say = (o) => console.log("@@" + JSON.stringify(o));
const noop = () => {};
const xor = (b) => Buffer.from(Buffer.from(b).map((x) => x ^ 0x5a));
const realRequest = http.request;
http.request = (o, ...rest) => { if (o && Number(o.port) === 9000) throw new Error("no Tally in this test"); return realRequest(o, ...rest); };
class Tray { setToolTip() {} setContextMenu() {} on() {} }
const app = {
  getVersion: () => process.env.APP_VERSION, requestSingleInstanceLock: () => true, quit: noop, on: noop, isPackaged: false, setLoginItemSettings: noop,
  getPath: () => process.env.USER_DATA, whenReady: () => Promise.resolve(),
  relaunch: () => { events.push("relaunch"); }, exit: (c) => { say({ exit: c, events }); process.exit(c); },
};
const fake = {
  app, Menu: { buildFromTemplate: () => ({}) }, Tray, nativeImage: { createEmpty: () => ({ addRepresentation: () => {} }), createFromDataURL: () => ({}) },
  shell: { openExternal: async (url) => { say({ open: url }); } }, dialog: { showErrorBox: (_t, m) => say({ dialog: m }) },
  safeStorage: { isAsyncEncryptionAvailable: async () => true, encryptStringAsync: async (s) => xor(s), decryptStringAsync: async (b) => ({ result: xor(b).toString("utf8"), shouldReEncrypt: false }) },
};
const load = Module._load;
Module._load = function (req, ...rest) {
  if (req === "electron") return fake;
  if (req.includes("electron-updater")) return { autoUpdater: {} };
  return load.call(this, req, ...rest);
};
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = new URL(String(url));
  if (u.hostname === "127.0.0.1") return realFetch(url, init);
  if (u.hostname !== "releases.test") throw new Error("no network in this test");
  if (u.pathname === "/check") return new Response(fs.readFileSync(process.env.ANSWER));
  return new Response(fs.readFileSync(process.env.PACKAGES + u.pathname));
};
require(process.argv[2]);
