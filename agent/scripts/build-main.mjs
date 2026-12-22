// Builds the Electron main process to dist/main as CommonJS.
// The package is ESM, so a nested package.json marks the output CommonJS: the main entry is loaded with require.
import { build } from "esbuild";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { updateModeFor } from "./publish-lib.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "dist/main");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

for (const name of ["index"]) {
  await build({
    entryPoints: [join(root, `src/main/${name}.ts`)],
    outfile: join(out, `${name}.js`),
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node22",
    // Runtime deps stay in node_modules, which electron-builder packs from package.json.
    external: ["electron", "electron-updater", "saxes", "better-sqlite3-multiple-ciphers", "exceljs"],
    // Source is ESM; these two are the only import.meta uses (store.ts, index.ts).
    define: {
      "import.meta.url": "__importMetaUrl",
      "import.meta.dirname": "__dirname",
      // D48: "auto" only for a signed build (both signing variables set), else "manual". Fixed at build time.
      __UPDATE_MODE__: JSON.stringify(updateModeFor(process.env)),
    },
    banner: { js: 'const __importMetaUrl = require("node:url").pathToFileURL(__filename).href;' },
    logLevel: "warning",
  });
}
writeFileSync(join(out, "package.json"), JSON.stringify({ type: "commonjs" }) + "\n");
