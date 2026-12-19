import { existsSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Load .env into process.env so server code (database path, auth secret,
// payment window) reads the same settings in dev and production.
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

export default defineConfig({
  server: { port: 3000 },
  resolve: { tsconfigPaths: true },
  ssr: { external: ["better-sqlite3"] },
  plugins: [tailwindcss(), tanstackStart(), viteReact()],
});
