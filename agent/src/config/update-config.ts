/** Settings for the component update check (D67). Nothing here is a secret: the endpoint is a public URL. */
export interface UpdateConfig {
  /** Public check-update URL. Empty = the check is off. */
  endpoint: string;
  channel: string;
  platform: string;
  checkEveryHours: number;
  timeoutMs: number;
  enabled: boolean;
}

export type ConfigSource = "default" | "file" | "env";

export const UPDATE_DEFAULTS: UpdateConfig = {
  endpoint: "https://pbjwwuowmksjatvnqyhk.supabase.co/functions/v1/check-update",
  channel: "stable",
  platform: "win-x64",
  checkEveryHours: 24,
  timeoutMs: 10_000,
  enabled: true,
};

export class ConfigError extends Error {}

const NAME = /^[a-z][a-z0-9_-]{1,31}$/;
const ENV: Record<keyof UpdateConfig, string> = {
  endpoint: "TALLYSYNC_UPDATE_ENDPOINT",
  channel: "TALLYSYNC_UPDATE_CHANNEL",
  platform: "TALLYSYNC_UPDATE_PLATFORM",
  checkEveryHours: "TALLYSYNC_UPDATE_CHECK_EVERY_HOURS",
  timeoutMs: "TALLYSYNC_UPDATE_TIMEOUT_MS",
  enabled: "TALLYSYNC_UPDATE_ENABLED",
};

function coerce(key: keyof UpdateConfig, raw: unknown, from: string): UpdateConfig[typeof key] {
  const bad = (why: string): never => {
    throw new ConfigError(`Setting update.${key} (${from}) ${why}.`);
  };
  switch (key) {
    case "endpoint": {
      if (typeof raw !== "string") return bad("must be text");
      if (raw === "") return raw;
      let u: URL;
      try {
        u = new URL(raw);
      } catch {
        return bad("is not a URL");
      }
      if (u.protocol !== "https:" || u.username !== "" || u.password !== "") return bad("must be an https URL without a user name");
      return raw;
    }
    case "channel":
    case "platform":
      return typeof raw === "string" && NAME.test(raw) ? raw : bad("must be lower-case letters, digits, - or _");
    case "checkEveryHours": {
      const n = typeof raw === "string" ? Number(raw) : raw;
      return typeof n === "number" && Number.isFinite(n) && n >= 1 && n <= 720 ? n : bad("must be between 1 and 720");
    }
    case "timeoutMs": {
      const n = typeof raw === "string" ? Number(raw) : raw;
      return typeof n === "number" && Number.isFinite(n) && n >= 1000 && n <= 120_000 ? n : bad("must be between 1000 and 120000");
    }
    case "enabled": {
      if (typeof raw === "boolean") return raw;
      if (raw === "1" || raw === "true") return true;
      if (raw === "0" || raw === "false") return false;
      return bad("must be true or false");
    }
  }
}

/** defaults < config file (`{"update": {...}}`) < environment. A bad value throws; unknown keys in the file are ignored. */
export function loadUpdateConfig(fileText: string | null, env: Record<string, string | undefined>): { config: UpdateConfig; sources: Record<keyof UpdateConfig, ConfigSource> } {
  const config: Record<string, unknown> = { ...UPDATE_DEFAULTS };
  const sources = Object.fromEntries(Object.keys(UPDATE_DEFAULTS).map((k) => [k, "default"])) as Record<keyof UpdateConfig, ConfigSource>;
  let file: Record<string, unknown> = {};
  if (fileText !== null) {
    try {
      const parsed = JSON.parse(fileText) as { update?: unknown };
      if (parsed.update !== undefined && (typeof parsed.update !== "object" || parsed.update === null || Array.isArray(parsed.update))) throw new Error();
      file = (parsed.update ?? {}) as Record<string, unknown>;
    } catch {
      throw new ConfigError("The config file is not valid JSON, or its update section is not an object.");
    }
  }
  for (const key of Object.keys(UPDATE_DEFAULTS) as (keyof UpdateConfig)[]) {
    if (file[key] !== undefined) {
      config[key] = coerce(key, file[key], "config file");
      sources[key] = "file";
    }
    const e = env[ENV[key]];
    if (e !== undefined && e !== "") {
      config[key] = coerce(key, e, "environment");
      sources[key] = "env";
    }
  }
  return { config: config as unknown as UpdateConfig, sources };
}
