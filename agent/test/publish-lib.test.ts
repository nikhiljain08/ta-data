import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs helper without type declarations
import * as lib from "../scripts/publish-lib.mjs";

const { compareVersions, isNewerThan, parseVersion, selectReleaseFiles, checkSigning, parseEnvFile, downloadUrl, signingEnv } = lib as Record<string, any>;

describe("versions", () => {
  it("accepts 0.1.N only", () => {
    expect(parseVersion("0.1.7")).toBe("0.1.7");
    expect(parseVersion("v0.1.7")).toBe("0.1.7");
    expect(() => parseVersion("1.0.0")).toThrow(/0\.1\.N/);
    expect(() => parseVersion("0.1")).toThrow();
    expect(() => parseVersion("0.1.x")).toThrow();
  });
  it("compares numerically, not as text", () => {
    expect(compareVersions("0.1.10", "0.1.9")).toBeGreaterThan(0);
    expect(compareVersions("0.1.2", "0.1.9")).toBeLessThan(0);
    expect(compareVersions("0.1.5", "v0.1.5")).toBe(0);
  });
  it("only a strictly newer version may be published", () => {
    expect(isNewerThan("0.1.3", "0.1.2")).toBe(true);
    expect(isNewerThan("0.1.2", "0.1.2")).toBe(false);
    expect(isNewerThan("0.1.1", "0.1.2")).toBe(false);
  });
  it("any version may be published when there is no release yet", () => {
    expect(isNewerThan("0.1.0", null)).toBe(true);
  });
});

describe("selectReleaseFiles", () => {
  const listing = [
    "release/TallySyncAgentSetup.exe",
    "release/TallySyncAgentSetup.exe.blockmap",
    "release/latest.yml",
    "release/builder-debug.yml",
    "release/builder-effective-config.yaml",
    "release/win-unpacked/TallySync Agent.exe",
    "release/win-unpacked/resources/app.asar",
  ];
  it("picks the installer, latest.yml and the blockmap, nothing else", () => {
    expect(selectReleaseFiles(listing).sort()).toEqual([
      "release/TallySyncAgentSetup.exe",
      "release/TallySyncAgentSetup.exe.blockmap",
      "release/latest.yml",
    ]);
  });
  it("works with Windows separators", () => {
    expect(selectReleaseFiles(["release\\TallySyncAgentSetup.exe", "release\\latest.yml", "release\\TallySyncAgentSetup.exe.blockmap"])).toHaveLength(3);
  });
  it("throws when a file is missing", () => {
    expect(() => selectReleaseFiles(["release/TallySyncAgentSetup.exe"])).toThrow(/latest\.yml/);
    expect(() => selectReleaseFiles(["release/latest.yml", "release/x.exe.blockmap"])).toThrow(/installer/);
  });
});

describe("checkSigning", () => {
  const full = { WIN_CSC_LINK: "cert.pfx", WIN_CSC_KEY_PASSWORD: "pw" };
  it("passes when both variables are set", () => {
    expect(checkSigning(full, false)).toEqual({ ok: true, unsigned: false, warning: null });
  });
  it("refuses when a variable is missing and --unsigned was not passed", () => {
    const r = checkSigning({ WIN_CSC_LINK: "cert.pfx" }, false);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/WIN_CSC_KEY_PASSWORD/);
    expect(checkSigning({}, false).error).toMatch(/WIN_CSC_LINK/);
  });
  it("treats empty values as missing", () => {
    expect(checkSigning({ WIN_CSC_LINK: "", WIN_CSC_KEY_PASSWORD: "" }, false).ok).toBe(false);
  });
  it("allows --unsigned with a warning that it will not auto-update", () => {
    const r = checkSigning({}, true);
    expect(r.ok).toBe(true);
    expect(r.unsigned).toBe(true);
    expect(r.warning).toMatch(/not auto-update/);
  });
  it("maps the WIN_ variables to the names electron-builder reads", () => {
    expect(signingEnv(full)).toEqual({ CSC_LINK: "cert.pfx", CSC_KEY_PASSWORD: "pw" });
    expect(signingEnv({})).toEqual({ CSC_IDENTITY_AUTO_DISCOVERY: "false" });
  });
});

describe("misc", () => {
  it("parses an env file, skipping comments and empty values", () => {
    expect(parseEnvFile("# c\nGH_TOKEN=abc\nEMPTY=\nQ=\"x y\"\n")).toEqual({ GH_TOKEN: "abc", Q: "x y" });
  });
  it("builds the stable download url", () => {
    expect(downloadUrl("TallySyncAgentSetup.exe")).toBe(
      "https://github.com/nikhiljain08/tallysync-downloads/releases/latest/download/TallySyncAgentSetup.exe",
    );
  });
});
