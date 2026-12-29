import { defineConfig, devices } from "@playwright/test";

/** مع E2E_SLOT تعمل نسخة ثانية بجانب الأولى. رابط السيرفر يُثبَّت عند البناء، فلكل نسخة بناؤها */
const slot = Number(process.env.E2E_SLOT ?? 0);
const web = `http://localhost:${3100 + slot}`;

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 60_000,
  use: {
    actionTimeout: 10_000,
    ...devices["Desktop Chrome"],
    // صور يراها إنسان
    ...(process.env.SHOTS && { deviceScaleFactor: 2 }),
    baseURL: web,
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
      url: `http://127.0.0.1:${4100 + slot}/api/health`,
    },
    {
      command: `pnpm exec next start --port ${3100 + slot}`,
      url: `${web}/login`,
    },
  ],
});
