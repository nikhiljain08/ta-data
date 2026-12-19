// Builds the website app (../web, Next.js standalone) and copies it to dist/web-app, which the agent runs as a child process (D66).
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const agent = join(dirname(fileURLToPath(import.meta.url)), "..");
const web = join(agent, "..", "web");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const run = (args) => execFileSync(npm, args, { cwd: web, stdio: "inherit", shell: process.platform === "win32" });
if (!existsSync(join(web, "node_modules"))) run(["ci", "--no-audit", "--no-fund"]);
run(["run", "build"]);
const out = join(agent, "dist", "web-app");
rmSync(out, { recursive: true, force: true });
cpSync(join(web, ".next", "standalone"), out, { recursive: true });
cpSync(join(web, ".next", "static"), join(out, ".next", "static"), { recursive: true });
if (existsSync(join(web, "public"))) cpSync(join(web, "public"), join(out, "public"), { recursive: true });
