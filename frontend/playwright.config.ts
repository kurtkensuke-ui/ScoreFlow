import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 180000,
  use: {
    baseURL: process.env.BASE_URL || "http://127.0.0.1:3000",
    launchOptions: { executablePath: process.env.CHROMIUM || undefined },
    viewport: { width: 1400, height: 900 },
  },
  reporter: "list",
});
