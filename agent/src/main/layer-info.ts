/** Baked in by build-main.mjs from package.json. Not defined in tests and in the mock. */
declare const __AGENT_VERSION__: string | undefined;
declare const __AGENT_API__: number | undefined;
declare const __RUNTIME_API__: number | undefined;

/** The version of this agent code. It differs from the app's own version once a downloaded agent runs. */
export const AGENT_VERSION: string = typeof __AGENT_VERSION__ === "undefined" ? "0.0.0" : __AGENT_VERSION__;
/** What this agent offers to a website. */
export const AGENT_API: number = typeof __AGENT_API__ === "undefined" ? 1 : __AGENT_API__;

export interface LauncherInfo {
  runtimeApi: number;
  /** The folder the installer's own agent lives in. */
  shippedDir: string;
}
const KEY = "__tallysyncLauncher";
export function setLauncherInfo(shippedDir: string): void {
  (globalThis as Record<string, unknown>)[KEY] = { runtimeApi: typeof __RUNTIME_API__ === "undefined" ? 1 : __RUNTIME_API__, shippedDir } satisfies LauncherInfo;
}
/** What the installed launcher says about itself. A downloaded agent must not answer this from its own build. */
export const launcherInfo = (): LauncherInfo | null => ((globalThis as Record<string, unknown>)[KEY] as LauncherInfo | undefined) ?? null;
