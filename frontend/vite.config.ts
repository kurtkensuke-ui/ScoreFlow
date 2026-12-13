import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const origin = env.VITE_API_ORIGIN?.trim().replace(/\/$/, "") || "";
  if (origin) {
    const url = new URL(origin);
    if (
      url.origin !== origin ||
      (url.protocol !== "https:" &&
        !(
          url.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
        ))
    )
      throw Error("VITE_API_ORIGIN must be an exact HTTPS origin");
  }
  return {
    plugins: [
      {
        name: "scoreflow-security",
        apply: "build",
        transformIndexHtml() {
          return [
            {
              tag: "meta",
              injectTo: "head-prepend",
              attrs: {
                "http-equiv": "Content-Security-Policy",
                content:
                  "default-src 'self'; connect-src 'self' " +
                  origin +
                  "; worker-src 'self' blob:; img-src 'self' blob: data:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; form-action 'self'",
              },
            },
          ];
        },
      },
    ],
    build: {
      target: "es2022",
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes("/node_modules/zod/")) return "schema";
            if (id.includes("/node_modules/dexie/")) return "storage";
          },
        },
      },
    },
    server: { proxy: { "/api": "http://127.0.0.1:9000" } },
  };
});
