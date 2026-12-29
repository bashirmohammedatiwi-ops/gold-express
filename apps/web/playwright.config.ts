import { mkdirSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";
import { MESSAGES_FILE } from "./e2e/portal/merchant.ts";

mkdirSync("e2e/.auth", { recursive: true });

/** مع E2E_SLOT تعمل نسخة ثانية بجانب الأولى. رابط السيرفر يُثبَّت عند البناء، فلكل نسخة بناؤها */
const slot = Number(process.env.E2E_SLOT ?? 0);
const web = `http://localhost:${3100 + slot}`;
/** المتصفح يفتح كل اسم ينتهي بـlocalhost على الجهاز نفسه */
const portal = `http://portal.localhost:${3100 + slot}`;
const carriers = `http://carriers.localhost:${3100 + slot}`;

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
  // الدخول أولاً، ثم تستعمل بقية الاختبارات جلستي المدير العام ومدير الفرع، وللتاجر ولشركة التوصيل جلستاهما
  projects: [
    { name: "sign-in", testMatch: /e2e\/sign-in\.spec\.ts$/ },
    {
      name: "screens",
      testIgnore: ["sign-in.spec.ts", "without-messages/**", /e2e\/(carrier-)?portal\//],
      dependencies: ["sign-in"],
    },
    {
      name: "portal-sign-in",
      testMatch: "portal/sign-in.spec.ts",
      use: { baseURL: portal },
      dependencies: ["sign-in"],
    },
    {
      name: "portal",
      testMatch: "portal/*.spec.ts",
      testIgnore: "portal/sign-in.spec.ts",
      use: { baseURL: portal },
      dependencies: ["portal-sign-in"],
    },
    {
      name: "carrier-portal-sign-in",
      testMatch: "carrier-portal/sign-in.spec.ts",
      use: { baseURL: carriers },
      dependencies: ["sign-in"],
    },
    {
      name: "carrier-portal",
      testMatch: "carrier-portal/*.spec.ts",
      testIgnore: "carrier-portal/sign-in.spec.ts",
      use: { baseURL: carriers },
      dependencies: ["carrier-portal-sign-in"],
    },
  ],
  webServer: [
    {
      command: `node test/e2e-server.ts > "${MESSAGES_FILE}"`,
      cwd: "../api",
      url: `http://127.0.0.1:${4100 + slot}/api/health`,
    },
    {
      command: `pnpm exec next start --port ${3100 + slot}`,
      env: { PORTAL_ORIGIN: portal, CARRIERS_ORIGIN: carriers },
      url: `${web}/login`,
    },
  ],
});
