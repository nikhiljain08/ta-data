// Builds the Electron main process to dist/main as CommonJS.
// The package is ESM, so a nested package.json marks the output CommonJS: the main entry is loaded with require.
import { build } from "esbuild";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { updateModeFor } from "./publish-lib.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// Another folder can be given, so that a test can build without touching dist/.
const dist = process.argv[2] ?? join(root, "dist");
const out = join(dist, "main");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
// publish.mjs --version: the app, the agent in it and layer.json must all say the same.
if (process.env.TALLYSYNC_BUILD_VERSION) pkg.version = process.env.TALLYSYNC_BUILD_VERSION;
// launcher.js is the runtime layer: only the installer brings it. index.js is the agent layer.
for (const name of ["launcher", "index"]) {
  await build({
    entryPoints: [join(root, `src/main/${name}.ts`)],
    outfile: join(out, `${name}.js`),
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    // Runtime deps stay in node_modules, which electron-builder packs from package.json.
    external: ["electron", "electron-updater", "saxes", "better-sqlite3-multiple-ciphers"],
    // Source is ESM; these two are the only import.meta uses (store.ts, index.ts, launcher.ts).
    define: {
      "import.meta.url": "__importMetaUrl",
      "import.meta.dirname": "__dirname",
      // D48: "auto" only for a signed build (both signing variables set), else "manual". Fixed at build time.
      __AGENT_VERSION__: JSON.stringify(pkg.version),
      __AGENT_API__: String(pkg.layers.agentApi),
      __RUNTIME_API__: String(pkg.layers.runtimeApi),
      __UPDATE_MODE__: JSON.stringify(updateModeFor(process.env)),
    },
    banner: { js: 'const __importMetaUrl = require("node:url").pathToFileURL(__filename).href;' },
    logLevel: "warning",
  });
}
writeFileSync(join(out, "package.json"), JSON.stringify({ type: "commonjs" }) + "\n");

// What `publish.mjs publish --component agent` uploads. It works in a folder of its own, so it carries its own package.json.
const layer = join(dist, "agent-layer");
rmSync(layer, { recursive: true, force: true });
mkdirSync(layer, { recursive: true });
for (const f of ["index.js", "package.json"]) copyFileSync(join(out, f), join(layer, f));
const info = { component: "agent", version: pkg.version, provides: { agent_api: pkg.layers.agentApi }, requires: {} };
writeFileSync(join(layer, "layer.json"), JSON.stringify(info, null, 2) + "\n");
