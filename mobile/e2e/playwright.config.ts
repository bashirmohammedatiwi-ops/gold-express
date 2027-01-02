import { mkdirSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";
import { MESSAGES_FILE } from "./phone.ts";

mkdirSync("test-results", { recursive: true });

/** التطبيق نفسه في متصفح بحجم هاتف، أمام سيرفر حقيقي ببيانات وهمية */
export default defineConfig({
  testMatch: "*.spec.ts",
  testIgnore: ["without-messages/*", "without-codes/*", "android/*"],
  workers: 1,
  timeout: 120_000,
  // جهاز GitHub يرسم الشاشة بمعالجه وحده، فتبقى أحياناً على دائرة الانتظار أكثر من خمس ثوانٍ
  expect: { timeout: 15_000 },
  // مجلد آخر، حتى لا يمسح Playwright سجل الرسائل عند بدايته
  outputDir: "test-results/runs",
  use: {
    ...devices["Pixel 7"],
    actionTimeout: 10_000,
    baseURL: "http://localhost:3200",
    locale: "ar-IQ",
    // تسجيلها يأخذ ثلث وقت المعالج، وهناك لا يفتحه أحد
    trace: process.env.CI ? "off" : "retain-on-failure",
    launchOptions: {
      env: { ...process.env, LC_ALL: "C.UTF-8" },
      ...(process.env.CHROMIUM_PATH && { executablePath: process.env.CHROMIUM_PATH }),
    },
  },
  webServer: [
    {
      command: `node test/e2e-server.ts > "${MESSAGES_FILE}"`,
      cwd: "../../apps/api",
      url: "http://127.0.0.1:4100/api/health",
    },
    {
      command: "node serve.ts ../merchant/build/web 3200 http://127.0.0.1:4100",
      url: "http://localhost:3200/",
    },
    {
      // مكان اللوحة: المندوب يدخل بحساب الموظفين، وتطبيقه لا يُنشر في متصفح
      command: "node serve.ts ../courier/build/web 3100 http://127.0.0.1:4100",
      url: "http://localhost:3100/",
    },
  ],
});
