// Run the agent from source: build, then start Electron on this folder with its own data folder (.dev-data),
// so it never touches the installed agent's data. Quit the installed agent first: two agents would both read Tally.
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
execFileSync(npm, ["run", "build"], { cwd: root, stdio: "inherit", shell: process.platform === "win32" });
const electron = createRequire(import.meta.url)("electron");
const child = spawn(electron, [".", `--user-data-dir=${join(root, ".dev-data")}`], { cwd: root, stdio: "inherit", env: { ...process.env, TALLYSYNC_DEV: "1" } });
child.on("exit", (code) => process.exit(code ?? 0));
