/** "auto" = electron-updater (signed builds). "manual" = tell the user to download and install by hand (unsigned builds, D48). */
export type UpdateMode = "auto" | "manual";

/** Set by build-main.mjs (esbuild define). Not defined in dev or tests, where the mode is manual. */
declare const __UPDATE_MODE__: string | undefined;

export function getUpdateMode(baked: string | undefined = typeof __UPDATE_MODE__ === "undefined" ? undefined : __UPDATE_MODE__): UpdateMode {
  return baked === "auto" ? "auto" : "manual";
}

/** The only link the download button ever opens. It is never taken from the API or from the window. */
export const MANUAL_DOWNLOAD_URL = "https://github.com/nikhiljain08/tallysync-downloads/releases/latest/download/TallySyncAgentSetup.exe";

// Small copy of the compare in scripts/publish-lib.mjs (src must not import from scripts). Wider: any x.y.z.
export function parseVersion(v: string): string {
  const m = /^v?(\d+\.\d+\.\d+)$/.exec(String(v).trim());
  if (!m) throw new Error("bad version");
  return m[1]!;
}

export function compareVersions(a: string, b: string): -1 | 0 | 1 {
  const pa = parseVersion(a).split(".").map(Number);
  const pb = parseVersion(b).split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

export const isNewer = (latest: string, current: string): boolean => compareVersions(latest, current) > 0;
