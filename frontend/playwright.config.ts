import { defineConfig } from "@playwright/test";
export default defineConfig({
  webServer: process.env.TEST_STATIC_BUILD
    ? {
        command:
          "npm exec -- vite preview --host 127.0.0.1 --port 4173 --strictPort",
        url: "http://127.0.0.1:4173",
      }
    : undefined,
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 180000,
  use: {
    baseURL: process.env.TEST_STATIC_BUILD
      ? "http://127.0.0.1:4173"
      : (process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/?$/, "/"),
    launchOptions: { executablePath: process.env.CHROMIUM || undefined },
    viewport: { width: 1400, height: 900 },
  },
  reporter: "list",
});
