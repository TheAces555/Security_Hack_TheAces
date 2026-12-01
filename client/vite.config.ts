import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { loadEnv } from "../tools/env.mjs";

// Same forgiving loader as the server: finds .env anywhere in the repo and accepts older names.
// Only the two public values reach the browser.
const { env } = loadEnv({ apply: false });

export default defineConfig({
  plugins: [react(), tailwindcss()],
  envDir: "..",
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(env.VITE_SUPABASE_URL ?? ""),
    "import.meta.env.VITE_SUPABASE_ANON_KEY": JSON.stringify(env.VITE_SUPABASE_ANON_KEY ?? ""),
  },
  server: {
    port: 5173,
    proxy: { "/api": { target: "http://localhost:4000", changeOrigin: false } },
    watch: { ignored: ["**/.env.local-hold"] },
  },
});
