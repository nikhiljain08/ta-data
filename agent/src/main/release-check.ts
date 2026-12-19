import { parseVersion } from "./update-info";

export const LATEST_RELEASE_API = "https://api.github.com/repos/nikhiljain08/tallysync-downloads/releases/latest";
const TIMEOUT_MS = 10_000;
const FAILED = "Could not check for updates.";

export type ReleaseFetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Manual update mode (D48). One anonymous GET to the public releases API of our downloads repo.
 * No token, no cookies, no body, no machine or user data. Only the tag is read from the answer;
 * any URL in it is ignored. Errors are replaced by fixed text. Never talks to Tally.
 */
export async function fetchLatestVersion(doFetch: ReleaseFetch = (u, i) => fetch(u, i)): Promise<string> {
  try {
    const res = await doFetch(LATEST_RELEASE_API, {
      method: "GET",
      headers: { accept: "application/vnd.github+json" },
      credentials: "omit",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status !== 200) {
      void res.body?.cancel().catch(() => {});
      throw new Error(FAILED);
    }
    const body = (await res.json()) as { tag_name?: unknown };
    if (typeof body.tag_name !== "string") throw new Error(FAILED);
    return parseVersion(body.tag_name);
  } catch {
    throw new Error(FAILED);
  }
}
