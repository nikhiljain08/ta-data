import { build } from "esbuild";
import { build as vite } from "vite";

await build({ entryPoints: ["src/main.ts"], bundle: true, platform: "node", format: "esm", packages: "external", outfile: "dist/main.js" });
await vite({ configFile: "ui/vite.config.mjs", logLevel: "warn" });
