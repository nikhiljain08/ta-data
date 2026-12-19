import type { NextConfig } from "next";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const nextConfig: NextConfig = {
  // The agent runs the built server (node server.js) as a child process (D66).
  output: "standalone",
  outputFileTracingRoot: dirname(fileURLToPath(import.meta.url)),
  poweredByHeader: false,
  // The agent's own page lives at "/", so the whole dashboard sits under /w.
  basePath: "/w",
};

export default nextConfig;
