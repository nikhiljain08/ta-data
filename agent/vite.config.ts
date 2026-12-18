import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The window is built to dist/renderer; main loads dist/renderer/index.html.
export default defineConfig({
  root: "src/renderer",
  base: "./",
  plugins: [react()],
  build: { outDir: "../../dist/renderer", emptyOutDir: true },
});
