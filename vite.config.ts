import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    "process.env.IS_PREACT": JSON.stringify("false"),
  },
  server: {
    proxy: {
      // Dev-only path to the local Agent Relay (OpenAI-compatible server in
      // front of the `claude` CLI). Keeps dev traffic on-machine and avoids
      // CORS. Does not exist in production builds.
      "/relay": {
        target: "http://127.0.0.1:18082",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/relay/, ""),
      },
    },
  },
});
