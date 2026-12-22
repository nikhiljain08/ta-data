#!/usr/bin/env node
// npm run build:installer [-- --out <file>]      writes release/TallySyncSetup.exe
// --config <file.json> replaces built-in settings; only for tests, never for a release.
import { readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { compile, shippedConfig, SMALL_INSTALLER_NAME } from "./installer-lib.mjs";

const { values } = parseArgs({ options: { out: { type: "string" }, config: { type: "string" } } });
try {
  const out = resolve(values.out ?? join(dirname(fileURLToPath(import.meta.url)), "../release", SMALL_INSTALLER_NAME));
  const config = { ...(await shippedConfig()), ...(values.config ? JSON.parse(readFileSync(values.config, "utf8")) : {}) };
  compile(config, out);
  console.log(`${out} (${Math.round(statSync(out).size / 1024)} KB)`);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
