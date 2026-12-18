const secrets = new Set<string>();

/** Anything registered here is hidden from every log line from now on. */
export function registerSecret(s: string): void {
  if (s.length >= 4) secrets.add(s);
}

export function redact(text: string): string {
  let out = text.replace(/Bearer\s+[^\s"',;]+/gi, "Bearer [redacted]");
  for (const s of secrets) out = out.split(s).join("[redacted]");
  return out;
}

type Sink = (line: string) => void;
type Level = "info" | "warn" | "error";

export function makeLogger(sink: Sink) {
  const emit = (level: Level, msg: string, extra?: unknown) => {
    let line = `${level} ${msg}`;
    if (extra !== undefined) {
      try {
        line += ` ${JSON.stringify(extra)}`;
      } catch {
        line += " [unserializable]";
      }
    }
    sink(redact(line));
  };
  return {
    info: (m: string, x?: unknown) => emit("info", m, x),
    warn: (m: string, x?: unknown) => emit("warn", m, x),
    error: (m: string, x?: unknown) => emit("error", m, x),
  };
}

export const log = makeLogger((l) => console.log(l));
