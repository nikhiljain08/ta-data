// Runs scripts/mock-agent.ts: bundles it with esbuild (the same way the agent is built), then starts it with node.
import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, ".mock");
const entry = process.argv[2] ?? "scripts/mock-agent.ts";
mkdirSync(out, { recursive: true });
await build({
  entryPoints: [join(root, entry)],
  outfile: join(out, "entry.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  external: ["better-sqlite3-multiple-ciphers", "electron", "saxes", "vitest"],
  banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
  logLevel: "warning",
});
const child = spawn(process.execPath, [join(out, "entry.mjs")], { cwd: root, stdio: "inherit" });
child.on("exit", (c) => process.exit(c ?? 0));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));
