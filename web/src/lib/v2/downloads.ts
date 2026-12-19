// Reads GitHub's public releases API only. No token, no Tally.
export const DOWNLOADS_REPO = "nikhiljain08/tallysync-downloads";
export const INSTALLER_FILE = "TallySyncAgentSetup.exe";
export const DEFAULT_INSTALLER_URL = `https://github.com/${DOWNLOADS_REPO}/releases/latest/download/${INSTALLER_FILE}`;
export const LATEST_RELEASE_API = `https://api.github.com/repos/${DOWNLOADS_REPO}/releases/latest`;
export const REVALIDATE_SECONDS = 600;

export type Release = {
  version: string;
  sizeBytes: number;
  sha256: string | null;
  publishedAt: string | null;
};

export type ReleaseResult = { kind: "release"; release: Release } | { kind: "none" } | { kind: "failed" };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export function parseRelease(json: unknown): Release | null {
  if (!isObj(json) || typeof json.tag_name !== "string" || !Array.isArray(json.assets)) return null;
  const asset = json.assets.find((a) => isObj(a) && a.name === INSTALLER_FILE);
  if (!isObj(asset) || typeof asset.size !== "number") return null;
  const digest = typeof asset.digest === "string" ? /^sha256:([0-9a-fA-F]+)$/.exec(asset.digest) : null;
  return {
    version: json.tag_name.replace(/^v/, ""),
    sizeBytes: asset.size,
    sha256: digest ? digest[1].toLowerCase() : null,
    publishedAt: typeof json.published_at === "string" ? json.published_at : null,
  };
}

export function installerUrl(env: string | undefined): string {
  const v = env?.trim();
  return v ? v : DEFAULT_INSTALLER_URL;
}

export function formatSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

export async function loadLatestRelease(fetchFn: typeof fetch = fetch): Promise<ReleaseResult> {
  try {
    const res = await fetchFn(LATEST_RELEASE_API, {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: REVALIDATE_SECONDS },
    } as RequestInit);
    if (res.status === 404) return { kind: "none" };
    if (!res.ok) return { kind: "failed" };
    const release = parseRelease(await res.json());
    return release ? { kind: "release", release } : { kind: "none" };
  } catch {
    return { kind: "failed" };
  }
}
