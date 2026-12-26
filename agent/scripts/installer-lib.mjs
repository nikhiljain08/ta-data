// Builds the small installer (installer/*.cs) with the C# compiler that is part of every Windows, or with mcs elsewhere (tests).
import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
import { parse } from "yaml";

const AGENT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const SMALL_INSTALLER_NAME = "TallySyncSetup.exe";
const REFS = ["System.dll", "System.Core.dll", "System.Drawing.dll", "System.Windows.Forms.dll", "System.Numerics.dll", "System.Web.Extensions.dll"];

/** null when this computer has no C# compiler. */
export function compiler() {
  if (process.platform === "win32") {
    const csc = join(process.env.WINDIR ?? "C:\\Windows", "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe");
    return existsSync(csc) ? csc : null;
  }
  return spawnSync("mcs", ["--version"]).status === 0 ? "mcs" : null;
}

/** What is built into the program. It all comes from the agent's own files, so the two cannot disagree. */
export async function shippedConfig() {
  const dir = mkdtempSync(join(tmpdir(), "ts-cfg-"));
  try {
    const file = join(dir, "c.mjs");
    buildSync({ entryPoints: [join(AGENT, "src/config/update-config.ts")], bundle: true, format: "esm", platform: "node", outfile: file, logLevel: "error" });
    const { UPDATE_DEFAULTS: u, SHIPPED_KEYS } = await import(`file://${file.replaceAll("\\", "/")}`);
    return { ...appIdentity(), endpoint: u.endpoint, channel: u.channel, platform: u.platform, keys: SHIPPED_KEYS };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function appIdentity() {
  const yml = parse(readFileSync(join(AGENT, "electron-builder.yml"), "utf8"));
  const pkg = JSON.parse(readFileSync(join(AGENT, "package.json"), "utf8"));
  const load = createRequire(createRequire(import.meta.url).resolve("app-builder-lib/package.json"));
  const { UUID } = load("builder-util-runtime");
  return {
    version: pkg.version,
    // The id electron-builder writes the installation folder under (NsisTarget.js).
    appGuid: UUID.v5(yml.appId, UUID.parse("50e065bc-3134-11e6-9bab-38c9862bdaf3")),
    appExe: `${yml.productName}.exe`,
    // Electron names the data folder after package.json.
    dataFolder: pkg.productName ?? pkg.name,
    runtimeUrl: `https://github.com/${yml.publish.owner}/${yml.publish.repo}/releases/download/v{version}/${yml.nsis.artifactName.replace("${ext}", "exe")}`,
  };
}

const text = (s) => {
  if (/[^\x20-\x7e]/.test(s)) throw new Error("Only plain characters can be built in.");
  return `@"${s.replaceAll('"', '""')}"`;
};

export function configSource(c) {
  if (!Array.isArray(c.keys) || c.keys.length === 0) throw new Error("No public signing key yet: add it to SHIPPED_KEYS in agent/src/config/update-config.ts first. Without it the installer would refuse every download.");
  for (const u of [c.endpoint, c.runtimeUrl]) if (!u.startsWith("https://")) throw new Error(`Not a secure address: ${u}`);
  for (const k of c.keys) if (Buffer.from(k.key, "base64").length !== 32) throw new Error(`Key ${k.id} is not a 32-byte public key.`);
  if (!/^\d+\.\d+\.\d+$/.test(c.version)) throw new Error("Bad version.");
  const s = (name, v) => `        public const string ${name} = ${text(v)};`;
  return `using System.Collections.Generic;
using System.Reflection;
using System.Runtime.Versioning;
[assembly: AssemblyTitle("TallySync Setup")]
[assembly: AssemblyProduct("TallySync")]
[assembly: AssemblyVersion("${c.version}.0")]
[assembly: AssemblyFileVersion("${c.version}.0")]
// Without this .NET keeps the network settings of its oldest version.
[assembly: TargetFramework(".NETFramework,Version=v4.7.2")]
namespace TallySync.Setup
{
    internal static class Config
    {
${[s("Endpoint", c.endpoint), s("Channel", c.channel), s("Platform", c.platform), s("RuntimeUrl", c.runtimeUrl), s("AppGuid", c.appGuid), s("AppExe", c.appExe), s("DataFolder", c.dataFolder)].join("\n")}
        public static readonly Dictionary<string, string> Keys = new Dictionary<string, string>
        {
${c.keys.map((k) => `            { ${text(k.id)}, ${text(k.key)} },`).join("\n")}
        };
    }
}
`;
}

/** Compiles `sources` (default: the whole installer) together with the settings. */
export function compile(config, out, { sources = ["Ed25519.cs", "Release.cs", "Setup.cs", "Program.cs"].map((f) => join(AGENT, "installer", f)), target = "winexe" } = {}) {
  const bin = compiler();
  if (bin === null) throw new Error("No C# compiler found. Windows has one built in; elsewhere install mono-mcs.");
  const settings = configSource(config);
  const dir = mkdtempSync(join(tmpdir(), "ts-installer-"));
  try {
    const cfg = join(dir, "Config.cs");
    writeFileSync(cfg, settings);
    mkdirSync(dirname(out), { recursive: true });
    const args = ["-nologo", "-optimize+", "-warnaserror+", `-target:${target}`, "-platform:anycpu", `-out:${out}`, ...REFS.map((r) => `-r:${r}`)];
    // The compiler that comes with Windows knows C# 5 only; hold mcs to the same.
    if (process.platform !== "win32") args.push("-langversion:5");
    if (target === "winexe") args.push(`-win32manifest:${join(AGENT, "installer/app.manifest")}`, `-win32icon:${join(AGENT, "assets/icon.ico")}`);
    execFileSync(bin, [...args, cfg, ...sources], { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
  } catch (e) {
    throw new Error(`The installer could not be compiled:\n${e.stdout ?? ""}${e.stderr ?? e.message}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
