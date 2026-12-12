import { defineConfig } from "vite";
export default defineConfig({
  build: {
    target: "es2022",
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/node_modules/zod/")) return "schema";
          if (id.includes("/node_modules/dexie/")) return "storage";
        },
      },
    },
  },
  server: { proxy: { "/api": "http://127.0.0.1:9000" } },
});
