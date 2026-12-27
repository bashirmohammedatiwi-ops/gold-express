import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 60_000,
  use: {
    actionTimeout: 10_000,
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:3100",
    locale: "ar-IQ",
    trace: "retain-on-failure",
    launchOptions: {
      // أسماء الملفات المنزّلة عربية
      env: { ...process.env, LC_ALL: "C.UTF-8" },
      // لاستعمال متصفح مثبت مسبقاً بدل نسخة Playwright
      ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }),
    },
  },
  // الدخول أولاً، ثم تستعمل بقية الاختبارات جلستي المدير العام ومدير الفرع
  projects: [
    { name: "sign-in", testMatch: "sign-in.spec.ts" },
    {
      name: "screens",
      testIgnore: ["sign-in.spec.ts", "without-messages/**"],
      dependencies: ["sign-in"],
    },
  ],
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
