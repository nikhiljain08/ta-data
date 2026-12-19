import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// One page goes to dist/renderer: dashboard.html is the website the agent serves on 127.0.0.1 (D61, D62). There is no desktop window.
export default defineConfig({
  root: "src/renderer",
  base: "./",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "../../dist/renderer",
    emptyOutDir: true,
    rollupOptions: { input: { dashboard: "src/renderer/dashboard.html" } },
  },
});
