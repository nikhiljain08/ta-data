import { app } from "electron";
import Module, { createRequire } from "node:module";
import { join } from "node:path";
import { chooseAgent } from "./components/launch";
import { ComponentStore } from "./components/store";
import { AGENT_VERSION, setLauncherInfo } from "./layer-info";

/**
 * The entry point of the installed app (the `runtime` layer, D67). It starts the newest agent that works: a downloaded one,
 * or the one the installer brought. Keep it small: only a new installer can change it.
 */
const SHIPPED = join(import.meta.dirname, "index.js");
const load = createRequire(SHIPPED);

/** Parts of the runtime, native code among them, always come from the installer and never from a downloaded folder. */
function shareRuntimeModules(): void {
  const paths = new Map<string, string>();
  for (const name of ["electron-updater", "saxes", "better-sqlite3-multiple-ciphers"]) paths.set(name, load.resolve(name));
  const m = Module as unknown as { _resolveFilename: (request: string, ...rest: unknown[]) => string };
  const original = m._resolveFilename;
  m._resolveFilename = function (request, ...rest) {
    return paths.get(request) ?? original.call(this, request, ...rest);
  };
}

function launch(): void {
  setLauncherInfo(import.meta.dirname);
  // A development run uses the code it was built from, unless updates are being tried out.
  if (!app.isPackaged && process.env["TALLYSYNC_UPDATE_DEV"] !== "1") return void load(SHIPPED);
  const dataDir = app.getPath("userData");
  const store = new ComponentStore(join(dataDir, "components"));
  // This build holds the launcher and the installer's agent, so they have one version.
  const version = chooseAgent({ store, shipped: AGENT_VERSION, dataDir, log: (l) => console.error(l) });
  if (version === null) return void load(SHIPPED);
  try {
    shareRuntimeModules();
    load(join(store.dir("agent", version), "index.js"));
  } catch (e) {
    console.error(`agent ${version} could not be loaded:`, e instanceof Error ? e.message : "unknown error");
    if (store.state().trial === undefined) store.reject("agent", version);
    else store.failTrial();
    app.relaunch();
    app.exit(1);
  }
}

// A second copy must not count as a start of a new agent, so the lock comes first. The agent asks again and gets the same answer.
if (app.requestSingleInstanceLock()) launch();
else app.quit();
