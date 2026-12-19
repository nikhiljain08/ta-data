import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";

/**
 * Runs the built website app (web/, a Next.js standalone server) as a child process on a private 127.0.0.1 port.
 * The agent's front door checks the PIN/cookie and proxies to it; the child reads data only through the agent's
 * read-only API with a bearer token (D66). It never touches Tally or the database file.
 */
export interface NextApp {
  port(): number | null;
  stop(): void;
}

const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const p = (s.address() as { port: number }).port;
      s.close(() => resolve(p));
    });
  });

export interface NextAppOptions {
  /** Folder holding server.js (the Next standalone output). */
  dir: string;
  /** Command that runs it as plain Node (Electron's own binary with ELECTRON_RUN_AS_NODE). */
  execPath: string;
  agentUrl: () => string;
  token: string;
  secret: string;
}

export async function startNextApp(o: NextAppOptions): Promise<NextApp> {
  const script = join(o.dir, "server.js");
  if (!existsSync(script)) throw new Error("the website app is missing");
  const port = await freePort();
  let up: number | null = null;
  let child: ChildProcess | null = spawn(o.execPath, [script], {
    cwd: o.dir,
    stdio: "ignore",
    windowsHide: true,
    env: {
      PATH: process.env["PATH"] ?? "",
      SystemRoot: process.env["SystemRoot"] ?? "",
      TEMP: process.env["TEMP"] ?? "",
      TMP: process.env["TMP"] ?? "",
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      AGENT_API_URL: o.agentUrl(),
      AGENT_API_TOKEN: o.token,
      TALLYSYNC_PROXY_SECRET: o.secret,
    },
  });
  child.once("exit", () => {
    up = null;
    child = null;
  });
  // Ready when the port answers.
  const deadline = Date.now() + 20_000;
  void (async () => {
    while (child !== null && Date.now() < deadline) {
      const ok = await new Promise<boolean>((resolve) => {
        const s = createServer();
        s.once("error", () => resolve(true));
        s.listen(port, "127.0.0.1", () => s.close(() => resolve(false)));
      });
      if (ok) {
        up = port;
        return;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  })();
  return { port: () => up, stop: () => void child?.kill() };
}
