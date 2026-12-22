// Pure helpers for publish.mjs (unit tested in test/publish-lib.test.ts).
export const DOWNLOADS_REPO = "nikhiljain08/tallysync-downloads";
export const INSTALLER_NAME = "TallySyncAgentSetup.exe";

export function parseVersion(v) {
  const m = /^v?(0\.1\.\d+)$/.exec(String(v).trim());
  if (!m) throw new Error(`Version "${v}" must look like 0.1.N`);
  return m[1];
}

export function compareVersions(a, b) {
  const pa = parseVersion(a).split(".").map(Number);
  const pb = parseVersion(b).split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** latest = newest published version, or null when the downloads repo has no release yet. */
export function isNewerThan(next, latest) {
  return latest == null || compareVersions(next, latest) > 0;
}

const base = (p) => p.split(/[\\/]/).pop() ?? p;

/** Installer, latest.yml, blockmap and (with `small`) the small installer from a build folder listing. Throws when one is missing. */
export function selectReleaseFiles(paths, small = false) {
  const pick = (test) => paths.filter((p) => test(base(p)));
  const installer = pick((n) => n === INSTALLER_NAME);
  const blockmap = pick((n) => n === `${INSTALLER_NAME}.blockmap`);
  const latest = pick((n) => n === "latest.yml");
  if (!installer.length) throw new Error(`The installer ${INSTALLER_NAME} was not built.`);
  if (!latest.length) throw new Error("latest.yml was not built.");
  if (!blockmap.length) throw new Error(`${INSTALLER_NAME}.blockmap was not built.`);
  if (!small) return [...installer, ...latest, ...blockmap];
  const setup = pick((n) => n === "TallySyncSetup.exe");
  if (!setup.length) throw new Error("TallySyncSetup.exe was not built.");
  return [...installer, ...latest, ...blockmap, ...setup];
}

export function checkSigning(env, unsigned) {
  const missing = ["WIN_CSC_LINK", "WIN_CSC_KEY_PASSWORD"].filter((n) => !env[n]);
  if (!missing.length) return { ok: true, unsigned: false, warning: null };
  if (unsigned) {
    return {
      ok: true,
      unsigned: true,
      warning: "Building UNSIGNED. Installed agents will not auto-update from an unsigned installer: they show a manual download prompt instead (D48).",
    };
  }
  return {
    ok: false,
    unsigned: false,
    error: `Missing code-signing settings: ${missing.join(", ")}. Set them, or pass --unsigned (unsigned installers use manual update: the agent only tells the user to download).`,
  };
}

/** electron-builder reads CSC_LINK and CSC_KEY_PASSWORD. */
export function signingEnv(env) {
  if (env.WIN_CSC_LINK && env.WIN_CSC_KEY_PASSWORD) {
    return { CSC_LINK: env.WIN_CSC_LINK, CSC_KEY_PASSWORD: env.WIN_CSC_KEY_PASSWORD };
  }
  return { CSC_IDENTITY_AUTO_DISCOVERY: "false" };
}

export function parseEnvFile(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2]) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return out;
}

export function downloadUrl(name = INSTALLER_NAME) {
  return `https://github.com/${DOWNLOADS_REPO}/releases/latest/download/${name}`;
}

/** "auto" (electron-updater, needs a signed build) only when both signing variables are set; otherwise "manual" (D48). */
export function updateModeFor(env) {
  return env.WIN_CSC_LINK && env.WIN_CSC_KEY_PASSWORD ? "auto" : "manual";
}

/** The environment for the build steps. --unsigned drops the signing variables so the build is manual mode and unsigned. */
export function buildEnvFor(env, unsigned) {
  if (!unsigned) return { ...env };
  const { WIN_CSC_LINK: _l, WIN_CSC_KEY_PASSWORD: _p, ...rest } = env;
  return rest;
}
