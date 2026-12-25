import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 60_000,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:3100",
    locale: "ar-IQ",
    trace: "retain-on-failure",
    // لاستعمال متصفح مثبت مسبقاً بدل نسخة Playwright
    ...(process.env.CHROMIUM_PATH
      ? { launchOptions: { executablePath: process.env.CHROMIUM_PATH } }
      : {}),
  },
  webServer: [
    {
      command: "node test/e2e-server.ts",
      cwd: "../api",
      url: "http://127.0.0.1:4100/api/health",
    },
    {
      command: "pnpm exec next start --port 3100",
      url: "http://localhost:3100/login",
    },
  ],
});
