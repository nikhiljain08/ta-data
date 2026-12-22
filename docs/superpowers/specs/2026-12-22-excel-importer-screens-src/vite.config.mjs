import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { fileURLToPath } from "node:url";
export default defineConfig({ plugins: [react(), tailwind(), viteSingleFile()], resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } } });
