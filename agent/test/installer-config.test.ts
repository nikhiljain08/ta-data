import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

const AGENT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = join(AGENT, "..");
const cfg = parse(readFileSync(join(AGENT, "electron-builder.yml"), "utf8")) as Record<string, any>;

describe("installer is per-user and stays in the app's own folder", () => {
  it("targets NSIS", () => {
    const t = (cfg["win"].target as unknown[]).map((x) => (typeof x === "string" ? x : (x as any).target));
    expect(t).toEqual(["nsis"]);
  });
  it("per-user, no admin, fixed install dir (default is %LOCALAPPDATA%\\Programs)", () => {
    expect(cfg["nsis"].perMachine).toBe(false);
    expect(cfg["nsis"].allowElevation).toBe(false);
    expect(cfg["nsis"].oneClick).toBe(true);
    expect(cfg["nsis"].allowToChangeInstallationDirectory).toBe(false);
    expect(cfg["win"].requestedExecutionLevel).toBe("asInvoker");
  });
  it("no custom NSIS script, include file or extra resource that could write elsewhere", () => {
    for (const k of ["script", "include", "warningsAsErrors"]) if (k !== "warningsAsErrors") expect(cfg["nsis"][k]).toBeUndefined();
    // The built website app, copied into the app's own resources folder (D66), and its node_modules as a second copy
    // because electron-builder drops node_modules from the first (D92). Both land under web-app.
    expect(cfg["extraResources"]).toEqual([
      { from: "dist/web-app", to: "web-app" },
      { from: "dist/web-app/node_modules", to: "web-app/node_modules", filter: ["**/*", "**/node_modules/**"] },
    ]);
    expect(cfg["extraFiles"]).toBeUndefined();
  });
  it("no absolute or parent path anywhere in the config", () => {
    const strings: string[] = [];
    const walk = (v: unknown): void => {
      if (typeof v === "string") strings.push(v);
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") Object.values(v).forEach(walk);
    };
    walk(cfg);
    expect(strings.filter((s) => /^[A-Za-z]:[\\/]|^\/|\.\.[\\/]|[\\/]Tally|tally\.ini/i.test(s) && !s.startsWith("!"))).toEqual([]);
  });
  it("uninstall keeps the user's data (D58, supersedes D34)", () => {
    expect(cfg["nsis"].deleteAppDataOnUninstall).toBe(false);
  });
});

describe("encrypted database module packaging (A0 notes, D51)", () => {
  const pkg = JSON.parse(readFileSync(join(AGENT, "package.json"), "utf8")) as Record<string, any>;
  const MOD = "better-sqlite3-multiple-ciphers";
  it("is a runtime dependency pinned to the exact version the spike tested", () => {
    expect(pkg["dependencies"][MOD]).toBe("13.2.0");
    expect(pkg["devDependencies"]?.[MOD]).toBeUndefined();
  });
  it("does not rebuild native modules from source (the prebuilt Node-API file is used)", () => {
    expect(cfg["npmRebuild"]).toBe(false);
  });
  it("keeps the win32-x64 .node file outside the asar", () => {
    expect(cfg["asarUnpack"]).toContain(`node_modules/${MOD}/prebuilds/win32-x64.node`);
  });
  it("leaves the other platforms' binaries and the C sources out of the installer", () => {
    const files = cfg["files"] as string[];
    for (const f of ["darwin-arm64", "darwin-x64", "linux-arm64", "linux-x64", "linuxmusl-arm64", "linuxmusl-x64", "win32-arm64"]) {
      expect(files, f).toContain(`!node_modules/${MOD}/prebuilds/${f}.node`);
    }
    expect(files).not.toContain(`!node_modules/${MOD}/prebuilds/win32-x64.node`);
    expect(files).toContain(`!node_modules/${MOD}/deps/**`);
    expect(files).toContain(`!node_modules/${MOD}/src/**`);
  });
});

describe("updates need a valid signature", () => {
  it("verifies the publisher signature of updates and names the publisher", () => {
    expect(cfg["win"].verifyUpdateCodeSignature).toBe(true);
    expect(String(cfg["win"].signtoolOptions?.publisherName ?? "")).not.toBe("");
  });
  it("publishes through GitHub releases and has no unsigned or downgrade switch", () => {
    expect(cfg["publish"].provider).toBe("github");
    expect(cfg["publish"].owner).toBe("nikhiljain08");
    expect(cfg["publish"].repo).toBe("tallysync-downloads");
    expect(cfg["nsis"].artifactName).toBe("TallySyncAgentSetup.${ext}");
    const text = readFileSync(join(AGENT, "electron-builder.yml"), "utf8");
    expect(text).not.toMatch(/allowUnsigned|allowDowngrade|verifyUpdateCodeSignature:\s*false/i);
  });
});

describe("over-install keeps userData (D48)", () => {
  it("app data is never removed by an update, and is kept on uninstall too (D58); the installer still tells the old uninstaller it is an update", () => {
    expect(cfg["nsis"].deleteAppDataOnUninstall).toBe(false);
    const nsis = join(AGENT, "node_modules/app-builder-lib/templates/nsis");
    const un = readFileSync(join(nsis, "uninstaller.nsh"), "utf8");
    expect(un).toMatch(/DELETE_APP_DATA_ON_UNINSTALL\s+\$\{ifNot\} \$\{isUpdated\}/);
    expect(readFileSync(join(nsis, "include/installUtil.nsh"), "utf8")).toMatch(/StrCpy \$0 "\$0 --updated"/);
  });
});

describe("CI workflow", () => {
  const text = readFileSync(join(ROOT, ".github/workflows/agent.yml"), "utf8");
  const wf = parse(text) as Record<string, any>;
  it("is valid and builds only on agent-v* tags", () => {
    expect(wf["on"].push.tags).toEqual(["agent-v*"]);
    expect(wf["jobs"].release.runs_on ?? wf["jobs"].release["runs-on"]).toBe("windows-latest");
    expect(wf["jobs"].release.if).toMatch(/refs\/tags\/agent-v/);
  });
  it("tests run before any build, and the release job needs them", () => {
    const steps = (wf["jobs"].test.steps as { run?: string }[]).map((s) => s.run ?? "");
    const i = (re: RegExp) => steps.findIndex((s) => re.test(s));
    expect(i(/npm ci/)).toBeGreaterThanOrEqual(0);
    expect(i(/npx vitest run/)).toBeGreaterThan(i(/npm ci/));
    expect(i(/npx tsc --noEmit/)).toBeGreaterThan(i(/npm ci/));
    expect(steps.some((s) => /electron-builder/.test(s))).toBe(false);
    expect([wf["jobs"].release.needs].flat()).toContain("test");
  });
  it("publishes with the downloads-repo token, not GITHUB_TOKEN", () => {
    expect(text).toMatch(/GH_TOKEN:\s*\$\{\{\s*secrets\.DOWNLOADS_TOKEN\s*\}\}/);
    expect(text).not.toMatch(/secrets\.GITHUB_TOKEN/);
  });
  it("signing values come from secrets only", () => {
    expect(text).toMatch(/secrets\.[A-Z_]+/);
    expect(text).not.toMatch(/CSC_KEY_PASSWORD:\s*[^$\s]/);
    expect(text).not.toMatch(/CSC_LINK:\s*[^$\s]/);
  });
});

describe("footprint.ps1 is read-only on the Tally folder", () => {
  const ps = readFileSync(join(AGENT, "scripts/footprint.ps1"), "utf8");
  const code = ps.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
  it("has the TallyDir parameter and compares three hashes", () => {
    expect(code).toMatch(/\[Parameter\(Mandatory\)\][\s\S]*\$TallyDir/);
    expect(code).toMatch(/Get-FileHash/);
    expect(code).toMatch(/exit 1/);
  });
  it.each(["Set-Content", "Add-Content", "Out-File", "Remove-Item", "Copy-Item", "Move-Item", "Rename-Item", "New-Item", "Clear-Content", "Set-ItemProperty", "Set-Acl", "Tee-Object", "WriteAllText", "WriteAllBytes", "\\.Delete\\(", "Start-Process", "Expand-Archive", "Compress-Archive", "(?<![\\w-])rm\\s", "(?<![\\w-])del\\s", "(?<![\\w-])mv\\s", "(?<![\\w-])cp\\s"])(
    "no %s",
    (w) => expect(code).not.toMatch(new RegExp(w, "i")),
  );
  it("no redirection operator writes to a file", () => {
    expect(code).not.toMatch(/(?<![2&])>{1,2}\s*[^\s&$]/);
  });
});
